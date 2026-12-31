"""Turns the scorer's metrics into the numbers behind the Launch odds page (/methodology/launch-odds).

    python accuracy_json.py --launch log.jsonl:v1-points-launch --survival log.jsonl:v1-points-survival [...]
    python accuracy_json.py --launch final_test_a.json --launch final_test_b.json --survival final_survival_test.json \
        --earlier trial [...]

A score is FILE or FILE:NAME: a run of the development log (the last one of that name), or a forecast in a final file
(the first one unless named). --earlier names the rebuilt earlier trial inside the final files. Development runs and final files never
mix: the page says which it shows. Also needed: --table (the odds table, whose names for the product types the page
repeats), --labels (what became of each name, from extract.py), --chemicals and --awards (epa_rates.json and sbir_rates.json), --out.
"""
import argparse
import json

import duckdb


def read(score):
    """One scored set: (is it final, its name, metrics, names left out as undecided, comparison with the other forecasts)."""
    path, _, name = score.partition(':')
    if path.endswith('.jsonl'):
        with open(path) as f:
            runs = [r for r in map(json.loads, f) if r['name'] == name and r['set'].startswith('dev_')]
        if not runs:
            raise SystemExit(f'{path} has no development run named {name}')
        return False, runs[-1]['set'], runs[-1]['metrics'], None, {}
    with open(path) as f:
        d = json.load(f)
    first = next(iter(d['forecasts']))
    if name not in ('', first):
        raise SystemExit(f'{path} compares its forecasts with {first}, not with {name}')
    return True, d['set'], d['forecasts'][first]['metrics'], d['unresolved_left_out'], {
        k: dict(brier=d['forecasts'][k]['metrics']['brier'], gain=v['skill'], range=v['ci95_owner_clustered'])
        for k, v in d['first_vs_others'].items()}


def period(score, earlier):
    final, name, m, undecided, others = read(score)
    # Names of one owner share a fate, so the range that resamples whole owners is the honest one.
    ranges = m.get('ci95_owner_clustered', m['ci95'])
    against = {
        'average': dict(brier=m['brier_overall'], gain=m['skill_vs_overall'], range=ranges['skill_vs_overall']),
        'productType': dict(brier=m['brier_class'], gain=m['skill_vs_class'], range=ranges['skill_vs_class']),
    }
    if final and earlier:
        if earlier not in others:
            raise SystemExit(f'{name} has no forecast named {earlier}')
        against['earlierTrial'] = others[earlier]
    out = dict(
        set=name, filed=sorted(int(y) for y in m['by_filing_year']), names=m['n'],
        forecast=m['mean_forecast'], observed=m['observed'], brier=m['brier'],
        plainAverage=m['base_rate_overall'], rankedRight=m['auc'], rankedRightByProductType=m['auc_class_rate'], against=against,
        tenths=[dict(names=d['n'], forecast=d['mean_forecast'], observed=d['observed']) for d in m['deciles']])
    if undecided is not None:
        out['undecided'] = undecided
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


# The scorer counts the trademarks an owner had filed before; that is all it knows of a company's size.
SIZES = [('0', 'None'), ('1-4', '1 to 4'), ('5-19', '5 to 19'), ('20-99', '20 to 99'), ('100+', '100 or more')]


def target(scores, earlier, types):
    read_ = [period(s, earlier) for s in scores]
    metrics = [m for _, _, m in read_]
    years = sorted({y for m in metrics for y in m['by_filing_year']})
    return {f for f, _, _ in read_}, dict(periods=[p for _, p, _ in read_], groups=dict(
        productType=groups(metrics, 'by_class', types),
        filedBefore=groups(metrics, 'by_owner_size', SIZES),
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
    p.add_argument('--earlier')
    for name in ['table', 'labels', 'chemicals', 'awards', 'out']:
        p.add_argument('--' + name, required=True)
    a = p.parse_args()
    with open(a.table) as f:
        questions = json.load(f)['questions']
    names = next(q for q in questions if q['id'] == 'productType')['answers']
    # Certification marks and the old US classes are no product type, so they appear in the totals only.
    types = [(t['id'].zfill(3), t['label']) for t in names]
    launch_kind, launch = target(a.launch, a.earlier, types)
    survival_kind, survival = target(a.survival, a.earlier, types)
    kinds = launch_kind | survival_kind
    if len(kinds) > 1:
        raise SystemExit('development runs and final files do not mix')
    out = dict(status='final' if kinds == {True} else 'development', launch=launch, survival=survival, steps=steps(a.labels),
               averages=dict(chemicals=average(a.chemicals), awards=average(a.awards)))
    with open(a.out, 'w') as f:
        json.dump(out, f, indent=1)
        f.write('\n')


if __name__ == '__main__':
    main()
