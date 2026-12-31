"""The past filings each model learns from, with outcomes known before its origin only."""
import re

import numpy as np

from lib import connect

WINDOW_YEARS = 8
FATE = 90  # months from registration to the day that says whether the name is still registered
DECIDED = 84  # by this age nearly every lapse is on record


# Read only when a query names them, so a forecast opens no outcome.
OTHERS = {'l': 'labels', 'cf': 'case'}


def load(data, columns, where, extra='', facts=None):
    facts = facts or f'{data}/facts'
    used = set(re.findall(r'\b(l|cf)\.', f'{columns}{extra} {where}'))
    joins = ' '.join(f"join read_parquet('{data}/tm/{OTHERS[t]}.parquet') {t} using (serial_no)" for t in sorted(used))
    with connect(f'{data}/tmp') as con:
        return con.execute(f"""select {columns}{extra} from read_parquet('{facts}/features.parquet') x join read_parquet('{facts}/record.parquet') r using (serial_no)
            join read_parquet('{facts}/keep.parquet') k using (serial_no) {joins} where {where} order by x.serial_no""").df()


def launch_rows(data, origin, columns, keep_open=False):
    """Every name allowed in the years before the origin whose fate was known by then, each with a weight.

    A name allowed two years ago is here only if its fate is known, and quick fates are known first. Each is weighted by one
    over the share of names that had been followed as long as its fate took (inverse probability of censoring), so the slow
    launches, seen only among older names, stand in for the recent ones still waiting. Fates known on or after the origin are blanked.

    The weights are right on average, not for each year: the known fates of last year's names are quick ones only, and those are mostly
    launches. A model whose facts give the year away would learn that. For it, `keep_open` returns the open names too, with
    weight 0 and `open_odds`: the launch rate of names that were still open as long after their allowance.
    """
    o = f"date '{origin}'"
    df = load(data, columns, f"l.cleared and not l.is_divided_child and l.cleared_dt < {o} and l.cleared_dt >= {o} - interval {WINDOW_YEARS} year",
              f", case when l.outcome_known_dt < {o} then l.launched::int end y, date_diff('day', l.cleared_dt, {o}) followed, case when l.outcome_known_dt < {o} then greatest(0, date_diff('day', l.cleared_dt, l.outcome_known_dt)) end took")
    followed = np.sort(df.followed.to_numpy())
    known = df.took.notna().to_numpy()
    df['weight'] = 0.0
    df.loc[known, 'weight'] = 1 / np.maximum(1 - np.searchsorted(followed, df.took[known].to_numpy()) / len(followed), 0.1)
    if not keep_open:
        return df[known].reset_index(drop=True)
    late = df[known].sort_values('took')
    w = late.weight.to_numpy()
    still = (np.cumsum((w * late.y.to_numpy(float))[::-1]) / np.cumsum(w[::-1]))[::-1]
    at = np.searchsorted(late.took.to_numpy(float), df.followed[~known].to_numpy(), 'right')
    df.loc[~known, 'open_odds'] = still[np.minimum(at, len(late) - 200)]
    return df


def finished_rows(data, origin, columns, years=6):
    """Names filed long enough before the origin (5.5 years) for a slow launch to be in, whose fate was known by then."""
    o = f"date '{origin}'"
    return load(data, columns, f"l.cleared and not l.is_divided_child and l.outcome_known_dt < {o} and x.filing_dt < {o} - interval 66 month and x.filing_dt >= {o} - interval 66 month - interval {years} year",
                ', l.launched::int y')


def registered_rows(data, origin, columns, years):
    """Names registered at least 84 months before the origin, going back `years` more, with their fate as it could be read that
    day: y is 0 if a cancellation dated before the origin is on record. `newest` marks those decided in the last year."""
    o = f"date '{origin}'"
    lost = f"select serial_no from read_parquet('{data}/tm/milestones.parquet') where cancel_dt < {o} and cancel_dt < registration_dt + interval {FATE} month"
    return load(data, columns, f"l.cleared and l.launched and not l.is_divided_child and l.registration_dt + interval {DECIDED} month < {o} and l.registration_dt >= {o} - interval {DECIDED} month - interval {round(years * 12)} month",
                f", (x.serial_no not in ({lost}))::int y, l.registration_dt >= {o} - interval {DECIDED + 12} month newest")


def rows_to_forecast(data, origin, columns, years=2, facts=None):
    """Every filing of the years from the origin. Nothing is read of what became of them."""
    o = f"date '{origin}'"
    return load(data, columns, f'x.filing_dt >= {o} and x.filing_dt < {o} + interval {years} year', facts=facts)
