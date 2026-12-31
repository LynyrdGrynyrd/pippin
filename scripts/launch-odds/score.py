"""Score forecasts against what happened, beside the overall rate and the rate of each product type.

    python score.py dev   --data DATA --target launch --origin 2016 --forecast f.parquet --name NAME [--train-rates r.json] [--groups g.parquet]
    python score.py check --data DATA --target launch --set test_a --forecast card=f.parquet
    python score.py final --data DATA --target launch --set test_a --forecast card=a.parquet --forecast trees=b.parquet --locked LOCKED --out result.json

dev scores two years of filings from the origin and adds a line to DATA/score.log.jsonl, so every look is on record. check says whether
forecasts cover a locked set, and opens no outcome. final opens LOCKED/truth.parquet and refuses when --out exists: a locked set is
scored once. accuracy_json.py reads both files.

A forecast has serial_no and p. Launched means registered with proof of use on file, and survival is asked only of names launched in that
sense. The plain rates come from filings old enough at the origin for slow launches to be in. --train-rates adds the rates of the card's own
training rows ({"overall": x, "class": {"009": y}}), --groups (serial_no and text columns) a breakdown per column. For launch, final scores the
first forecast once more with every registered name counted as launched.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import sys

import numpy as np

from lib import connect

RESAMPLES = 200
SETS = {'launch': ('test_a', 'test_b'), 'survival': ('survival_test',)}
DEV = {'launch': (2012, 2014, 2016), 'survival': (2009, 2011)}
ORIGIN = {'launch': '2018-01-01', 'survival': '2013-01-01'}
OUTCOME = {'launch': 'launched', 'survival': 'survived_7_5'}


def refuse(why):
    sys.exit(f'REFUSED: {why}')


def fingerprint(path):
    with open(path, 'rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def plain_rates(con, tm, target, origin):
    """The overall rate and each type's, from outcomes known by the origin. A small type leans on the overall rate, as if 50 average names
    were added. Launch: filed 11 to 5.5 years before. Survival: registered 13 to 7.5 years before."""
    o = f"date '{origin}'"
    if target == 'launch':
        rows = f"launched::int y from read_parquet('{tm}/labels.parquet') where cleared and resolved and outcome_known_dt < {o} and filing_dt >= {o} - interval 11 year and filing_dt < {o} - interval 66 month"
    else:
        rows = f"survived_7_5::int y from read_parquet('{tm}/labels.parquet') where cleared and launched and survived_7_5 is not null and survival_known_dt < {o} and registration_dt >= {o} - interval 13 year"
    con.execute(f"create or replace temp table past as select l.*, s.primary_class from (select serial_no, {rows}) l left join read_parquet('{tm}/strata.parquet') s using (serial_no)")
    n, mean = con.execute('select count(*), avg(y) from past').fetchone()
    return {'n': n, 'overall': mean, 'class': {c: (y + 50 * mean) / (k + 50) for c, y, k in con.execute('select primary_class, sum(y), count(*) from past group by primary_class').fetchall()}}


def check(con, path, rows):
    """A forecast has to give every filing one probability."""
    columns = [r[0] for r in con.execute(f"describe select * from read_parquet('{path}')").fetchall()]
    if 'serial_no' not in columns or 'p' not in columns:
        refuse(f'{path} needs columns serial_no and p')
    n, distinct = con.execute(f"select count(*), count(distinct serial_no) from read_parquet('{path}')").fetchone()
    missing, bad = con.execute(f"select count(*) filter (f.serial_no is null), count(*) filter (f.serial_no is not null and not coalesce(f.p between 0 and 1 and not isnan(f.p::double), false)) from {rows} left join read_parquet('{path}') f using (serial_no)").fetchone()
    if n != distinct or missing or bad:
        refuse(f'{path}: {n - distinct} filings twice, {missing} missing, {bad} forecasts empty or outside 0 to 1')


def joined(con, tm, path, rows, groups):
    """The scored filings with their forecast, outcome and what the breakdowns go by."""
    extra = [c[0] for c in con.execute(f"describe select * from read_parquet('{groups}')").fetchall() if c[0] != 'serial_no'] if groups else []
    more = ''.join(f""", coalesce(g."{c}"::varchar, 'none') "by_{c}" """ for c in extra)
    join = f"left join read_parquet('{groups}') g using (serial_no)" if groups else ''
    return con.execute(f"""select f.p::double p, t.y::double y, coalesce(s.primary_class, 'none') by_class, s.filing_year::varchar by_filing_year, s.size_band by_owner_size,
          s.is_divided_child::varchar by_divided_child, coalesce(s.owner_norm, t.serial_no) owner{more}
        from {rows} t join read_parquet('{path}') f using (serial_no) join read_parquet('{tm}/strata.parquet') s using (serial_no) {join} order by t.serial_no""").df()


def auc(p, y, w=None):
    """The chance that a name that did it has a higher forecast than one that did not; ties count half. p is sorted."""
    w = np.ones(len(p)) if w is None else w
    start = np.r_[0, np.flatnonzero(np.diff(p)) + 1]
    yes, no = np.add.reduceat(w * y, start), np.add.reduceat(w * (1 - y), start)
    pairs = yes.sum() * no.sum()
    return float((yes * (np.cumsum(no) - no / 2)).sum() / pairs) if pairs else None


def calibration(p, y):
    """Intercept and slope of a logistic regression of the outcome on the forecast's log-odds: 0 and 1 when it is calibrated."""
    p = np.clip(p, 1e-6, 1 - 1e-6)
    X = np.c_[np.ones(len(p)), np.log(p / (1 - p))]
    if X[:, 1].std() < 1e-9:
        return None, None
    b = np.array([0.0, 1.0])
    for _ in range(30):
        m = 1 / (1 + np.exp(-X @ b))
        step = np.linalg.solve(X.T @ (X * (m * (1 - m))[:, None]), X.T @ (y - m))
        b += step
        if abs(step).max() < 1e-9:
            break
    return float(b[0]), float(b[1])


def digits(v, k=5):
    return None if v is None else round(float(v), k)


def interval(values):
    return [digits(np.nanpercentile(values, 2.5)), digits(np.nanpercentile(values, 97.5))]


def group(p, y, overall, by_class):
    order, error = np.argsort(p, kind='stable'), ((p - y) ** 2).mean()
    skill = {k: digits(1 - error / e) if e else None for k, e in (('skill_vs_overall', ((overall - y) ** 2).mean()), ('skill_vs_class', ((by_class - y) ** 2).mean()))}
    return {'n': len(y), 'mean_forecast': digits(p.mean()), 'observed': digits(y.mean()), 'brier': digits(error), **skill, 'auc': digits(auc(p[order], y[order]))}


def metrics(df, rates, trained=None, owners=False):
    rng = np.random.default_rng(20261230)
    n = len(df)
    # Ties in random order, so that the tenths of a flat forecast mean nothing.
    df = df.iloc[np.lexsort((rng.random(n), df.p))]
    p, y = df.p.to_numpy(), df.y.to_numpy()
    plain = {'overall': np.full(n, rates['overall']), 'class': df.by_class.map(rates['class']).fillna(rates['overall']).to_numpy()}
    if trained:
        plain['train_rates'] = df.by_class.map(trained['class']).fillna(trained['overall']).to_numpy()
    error, clipped = (p - y) ** 2, np.clip(p, 1e-6, 1 - 1e-6)
    errors = {k: (v - y) ** 2 for k, v in plain.items()}
    order = np.argsort(plain['class'], kind='stable')
    m = {'n': n, 'observed': digits(y.mean()), 'mean_forecast': digits(p.mean()), 'auc': digits(auc(p, y)), 'brier': digits(error.mean(), 6),
         'log_loss': digits(-(y * np.log(clipped) + (1 - y) * np.log(1 - clipped)).mean(), 6), 'base_rate_overall': digits(rates['overall']), 'base_rate_n': rates['n']}
    for k, e in errors.items():
        m |= {f'brier_{k}': digits(e.mean(), 6), f'skill_vs_{k}': digits(1 - error.mean() / e.mean())}
    m['auc_class_rate'] = digits(auc(plain['class'][order], y[order]))
    m['calibration_intercept'], m['calibration_slope'] = map(digits, calibration(p, y))
    twentieth, tenth = np.arange(n) * 20 // n, np.arange(n) * 10 // n
    m['ece_20'] = digits(np.abs(np.bincount(twentieth, p - y)).sum() / n)
    size = np.bincount(tenth)
    m['deciles'] = [{'decile': i + 1, 'n': int(k), 'mean_forecast': digits(f / k), 'observed': digits(o / k)} for i, (k, f, o) in enumerate(zip(size, np.bincount(tenth, p), np.bincount(tenth, y)))]
    draws = {'auc': [], 'top_decile': [], 'bottom_decile': [], **{f'skill_vs_{k}': [] for k in plain}}
    for _ in range(RESAMPLES):
        w = (rng.multinomial(n, np.full(n, 1 / n)) if n < 50000 else rng.poisson(1.0, n)).astype(float)
        draws['auc'].append(auc(p, y, w))
        for k, e in errors.items():
            draws[f'skill_vs_{k}'].append(1 - (w @ error) / (w @ e))
        for k, i in (('top_decile', 9), ('bottom_decile', 0)):
            draws[k].append((w * y)[tenth == i].sum() / w[tenth == i].sum())
    m['ci95'] = {k: interval(v) for k, v in draws.items()}
    if owners:
        # One owner's names share a fate, so whole owners are drawn again, not names.
        _, g = np.unique(df.owner.to_numpy(), return_inverse=True)
        k = g.max() + 1
        own, theirs, skill = np.bincount(g, error), {b: np.bincount(g, e) for b, e in errors.items()}, {b: [] for b in errors}
        for _ in range(RESAMPLES):
            w = np.bincount(rng.integers(0, k, k), minlength=k)
            for b in errors:
                skill[b].append(1 - (w @ own) / (w @ theirs[b]))
        m |= {'owner_clusters': int(k), 'ci95_owner_clustered': {f'skill_vs_{b}': interval(v) for b, v in skill.items()}}
    for by in [c for c in df.columns if c.startswith('by_')]:
        m[by] = {str(key): group(p[i], y[i], plain['overall'][i], plain['class'][i]) for key, i in df.reset_index(drop=True).groupby(by).indices.items()}
    return m


def show(name, m):
    print(f"{name}: n={m['n']:,} observed={m['observed']:.4f} mean={m['mean_forecast']:.4f} AUC={m['auc']} Brier={m['brier']} log loss={m['log_loss']}")
    print('  skill ' + ', '.join(f'{k[9:]} {v} {m["ci95"][k]}' for k, v in m.items() if k.startswith('skill_vs_')) + f"; calibration {m['calibration_intercept']} {m['calibration_slope']}")
    print('  tenths ' + ' '.join(f"{x['mean_forecast']:.2f}/{x['observed']:.2f}" for x in m['deciles']))


def dev(con, a, tm, trained):
    if a.origin not in DEV[a.target] or not a.name or len(a.forecast) != 1:
        refuse(f'dev needs --name, one --forecast and an --origin among {DEV[a.target]}')
    o, path = f"date '{a.origin}-01-01'", a.forecast[0]
    known = 'resolved' if a.target == 'launch' else 'launched and survived_7_5 is not null'
    con.execute(f"create temp table truth as select serial_no, {OUTCOME[a.target]}::int y from read_parquet('{tm}/labels.parquet') where cleared and {known} and filing_dt >= {o} and filing_dt < {o} + interval 2 year")
    check(con, path, 'truth')
    m = metrics(joined(con, tm, path, 'truth', a.groups), plain_rates(con, tm, a.target, f'{a.origin}-01-01'), trained)
    with open(f'{a.data}/score.log.jsonl', 'a') as f:
        f.write(json.dumps({'time': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'), 'name': a.name, 'set': f'dev_{a.target}_{a.origin}', 'sha256': fingerprint(path), 'metrics': m}) + '\n')
    show(f'{a.name} [dev {a.target} {a.origin}]', m)


def final(con, a, tm, trained):
    if a.set not in SETS[a.target]:
        refuse(f'--set is one of {SETS[a.target]}')
    con.execute(f"""create temp table listed as select serial_no from read_parquet('{tm}/test_index.parquet') where "set" = '{a.set}'""")
    forecasts = dict(f.split('=', 1) for f in a.forecast)
    for path in forecasts.values():
        check(con, path, 'listed')
    if a.mode == 'check':
        return print(f'{len(forecasts)} forecast(s) cover {a.set}')
    if not (a.locked and a.out) or os.path.exists(a.out):
        refuse('final needs --locked, and an --out that does not exist yet')
    asked = 'true' if a.target == 'launch' else 'launched'
    con.execute(f"create temp table truth as select serial_no, {OUTCOME[a.target]}::int y, resolved and y is not null known, registered::int registered from read_parquet('{a.locked}/truth.parquet') semi join listed using (serial_no) where {asked}")
    con.execute('create temp table scored as select serial_no, y from truth where known')
    con.execute('create temp table registered as select serial_no, registered y from truth where known')
    listed, asked_of, scored = (con.execute(f'select count(*) from {t}').fetchone()[0] for t in ('listed', 'truth', 'scored'))
    rates = plain_rates(con, tm, a.target, ORIGIN[a.target])
    result = {'set': a.set, 'target': a.target, 'origin': ORIGIN[a.target], 'listed': listed, 'registered_without_use_left_out': listed - asked_of, 'unresolved_left_out': asked_of - scored, 'forecasts': {}}
    frames = {k: joined(con, tm, path, 'scored', a.groups) for k, path in forecasts.items()}
    first, *others = frames
    for k, df in frames.items():
        m = metrics(df, rates, trained, owners=True)
        if a.target == 'launch':
            # What the score would be if every name still pending failed, and if every one launched.
            m['brier_if_pending_never_launch'], m['brier_if_pending_all_launch'] = (digits(con.execute(f"select avg((f.p - if(t.known, t.y, {y})) ** 2) from truth t join read_parquet('{forecasts[k]}') f using (serial_no)").fetchone()[0], 6) for y in (0, 1))
            if k == first:
                m['counting_registered'] = {x: v for x, v in metrics(joined(con, tm, forecasts[k], 'registered', a.groups), rates).items() if not x.startswith('by_')}
        result['forecasts'][k] = {'sha256': fingerprint(forecasts[k]), 'metrics': m}
        show(f'{k} [{a.set}]', m)
    _, g = np.unique(frames[first].owner.to_numpy(), return_inverse=True)
    rng, k = np.random.default_rng(1), g.max() + 1
    error = {f: np.bincount(g, (df.p - df.y) ** 2) for f, df in frames.items()}
    draws = [np.bincount(rng.integers(0, k, k), minlength=k) for _ in range(RESAMPLES)]
    result['first_vs_others'] = {f: {'skill': digits(1 - error[first].sum() / error[f].sum()), 'ci95_owner_clustered': interval([1 - (w @ error[first]) / (w @ error[f]) for w in draws])} for f in others}
    with open(a.out, 'x') as f:
        json.dump(result, f, indent=1)
    print('first against the others', result['first_vs_others'])


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('mode', choices=['dev', 'check', 'final'])
    p.add_argument('--data', required=True)
    p.add_argument('--target', choices=['launch', 'survival'], required=True)
    p.add_argument('--origin', type=int)
    p.add_argument('--set')
    p.add_argument('--forecast', action='append', required=True)
    for name in ['name', 'train-rates', 'groups', 'locked', 'out']:
        p.add_argument(f'--{name}')
    a = p.parse_args()
    with connect(f'{a.data}/tmp', '3GB') as con:
        trained = json.load(open(a.train_rates)) if a.train_rates else None
        (dev if a.mode == 'dev' else final)(con, a, f'{a.data}/tm', trained)
