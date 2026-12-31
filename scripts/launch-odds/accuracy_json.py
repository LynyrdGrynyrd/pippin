"""Turns the scorer's metrics into the numbers behind the Launch odds page (/methodology/launch-odds).

    python accuracy_json.py --launch log.jsonl:NAME --survival log.jsonl:NAME [...]
    python accuracy_json.py --launch final_test_a.json --launch final_test_b.json --survival final_survival_test.json [...]

A score is FILE:NAME, a run of the development log (the last one of that name), or a final FILE, whose first forecast is the card; the
others go by the names in RIVALS. Every score needs score.py's --groups. Development runs and final files never mix: the page says which
it shows. Also needed: --table (the odds table, whose names for the product types the page
repeats), --labels (what became of each name, from extract.py), --traced (names looked up by hand on the web, and what the files say of them), --chemicals and --awards (epa_rates.json and sbir_rates.json), --out.
"""
import argparse
import json

import duckdb


# What the page calls the other forecasts of a final file, and the names they were scored under.
RIVALS = {'sameNames': 'own_class', 'fuller': 'trees', 'earlierTrial': 'trial1', 'earlierTrialWithFlags': 'trial1_flags'}


def ends(m):
    """What happened to the tenth with the worst odds and to the tenth with the best."""
    return [m['deciles'][0]['observed'], m['deciles'][-1]['observed']]


def read(score, target):
    """One scored set: (is it final, its name, metrics, the whole final file or None)."""
    path, _, name = score.partition(':')
    if path.endswith('.jsonl'):
        with open(path) as f:
            runs = [r for r in map(json.loads, f) if r['name'] == name and r['set'].startswith(f'dev_{target}_')]
        if not runs:
            raise SystemExit(f'{path} has no development run of {target} named {name}')
        return False, runs[-1]['set'], runs[-1]['metrics'], None
    with open(path) as f:
        d = json.load(f)
    return True, d['set'], next(iter(d['forecasts'].values()))['metrics'], d


def period(score, target):
    final, name, m, d = read(score, target)
    # Names of one owner share a fate, so the range that resamples whole owners is the honest one.
    ranges = m.get('ci95_owner_clustered', m['ci95'])
    against = {
        'average': dict(brier=m['brier_overall'], gain=m['skill_vs_overall'], range=ranges['skill_vs_overall']),
        'productType': dict(brier=m['brier_class'], gain=m['skill_vs_class'], range=ranges['skill_vs_class']),
    }
    for key, rival in RIVALS.items() if final else ():
        if rival in d['first_vs_others']:
            other, versus = d['forecasts'][rival]['metrics'], d['first_vs_others'][rival]
            against[key] = dict(brier=other['brier'], gain=versus['skill'], range=versus['ci95_owner_clustered'], **({} if key == 'sameNames' else dict(ends=ends(other))))
    out = dict(
        set=name, filed=sorted(int(y) for y in m['by_filing_year']), names=m['n'],
        forecast=m['mean_forecast'], observed=m['observed'], brier=m['brier'],
        plainAverage=m['base_rate_overall'], rankedRight=m['auc'], rankedRightByProductType=m['auc_class_rate'], against=against,
        tenths=[dict(names=d['n'], forecast=d['mean_forecast'], observed=d['observed']) for d in m['deciles']])
    if final:
        out['undecided'] = d['unresolved_left_out']
    split, whole = map({k.lower(): v for k, v in m['by_divided_child'].items()}.get, ('true', 'false'))
    if split:
        out['splitOff'] = dict(names=split['n'], observed=split['observed'], without=dict(forecast=whole['mean_forecast'], observed=whole['observed']))
    if final and d['target'] == 'launch':
        # Names still pending could end either way; the averages are the card's own, by product type and overall.
        bounds = ['brier_if_pending_never_launch', 'brier_if_pending_all_launch']
        out['aheadEitherWay'] = all(m[b] < d['forecasts'][k]['metrics'][b] for b in bounds for k in ('own_class', 'own_overall'))
        out['countingRegistered'] = dict(observed=m['counting_registered']['observed'], gainOnProductType=m['counting_registered']['skill_vs_class'])
    return final, out, m


def merged(parts):
    """One group over several scored sets. A gain does not average, but the squared errors behind it do."""
    n = sum(g['n'] for g in parts)
    mean = lambda f: sum(g['n'] * f(g) for g in parts) / n
    gain = lambda key: round(1 - mean(lambda g: g['brier']) / mean(lambda g: g['brier'] / (1 - g[key])), 5)
    return dict(names=n, forecast=round(mean(lambda g: g['mean_forecast']), 5), observed=round(mean(lambda g: g['observed']), 5),
                gainOnAverage=gain('skill_vs_overall'), gainOnProductType=gain('skill_vs_class'))


def groups(metrics, key, order):
    """The groups the scored sets hold, in the given order of (code in the scorer, name on the page)."""
    found = {label: [m[key][code] for m in metrics if code in m[key]] for code, label in order}
    return [dict(label=label, **merged(parts)) for label, parts in found.items() if parts]


FILED_BEFORE = [('none', 'None')] + [(x, x) for x in ('1 to 4', '5 to 19', '20 to 99', '100 to 499', '500 or more')]
WHERE = [('US', 'In the US'), ('abroad', 'Abroad')]


def scored(scores, target, types):
    read_ = [period(s, target) for s in scores]
    metrics = [m for _, _, m in read_]
    years = sorted({y for m in metrics for y in m['by_filing_year']})
    return {f for f, _, _ in read_}, dict(periods=[p for _, p, _ in read_], groups=dict(
        productType=groups(metrics, 'by_class', types),
        filedBefore=groups(metrics, 'by_filed_before', FILED_BEFORE),
        where=groups(metrics, 'by_where', WHERE),
        yearFiled=groups(metrics, 'by_filing_year', [(y, y) for y in years])))


def average(path):
    """The one row of all cases in a table of base rates."""
    with open(path) as f:
        row = next(r for r in json.load(f)['rows'] if r['table'] == 'All')
    return dict(cases=row['n'], rate=row['rate'], years=[int(y[:4]) for y in row['years'].split(' to ')])


STEPS = (2009, 2012)


def steps(labels):
    """What became of every name filed in some years, whether or not the office allowed it. A split-off case is no new name."""
    n, allowed, launched, stayed = duckdb.execute(f"""select count(*), avg(cleared::int), avg((cleared and launched)::int),
        avg((cleared and launched and coalesce(survived_7_5, false))::int)
        from '{labels}' where not is_divided_child and year(filing_dt) between {STEPS[0]} and {STEPS[1]}""").fetchone()
    return dict(filed=list(range(STEPS[0], STEPS[1] + 1)), names=n, allowed=round(allowed, 5), launched=round(launched, 5), stayed=round(stayed, 5))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--launch', action='append', required=True)
    p.add_argument('--survival', action='append', required=True)
    for name in ['table', 'labels', 'traced', 'chemicals', 'awards', 'out']:
        p.add_argument('--' + name, required=True)
    a = p.parse_args()
    with open(a.traced) as f:
        traced = json.load(f)
    with open(a.table) as f:
        table = json.load(f)
    names = next(q for q in table['questions'] if q['id'] == 'productType')['answers']
    # Certification marks and the old US classes are no product type, so they appear in the totals only.
    types = [(t['id'].zfill(3), t['label']) for t in names]
    launch_kind, launch = scored(a.launch, 'launch', types)
    survival_kind, survival = scored(a.survival, 'survival', types)
    for target, numbers in (('launch', launch), ('survival', survival)):
        numbers['shownAverage'] = table[target]['average']
    kinds = launch_kind | survival_kind
    if len(kinds) > 1:
        raise SystemExit('development runs and final files do not mix')
    out = dict(status='final' if kinds == {True} else 'development', launch=launch, survival=survival, steps=steps(a.labels), traced=traced,
               averages=dict(chemicals=average(a.chemicals), awards=average(a.awards)))
    with open(a.out, 'w') as f:
        json.dump(out, f, indent=1)
        f.write('\n')


if __name__ == '__main__':
    main()
