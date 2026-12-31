"""No fact may change when everything after the filing day is removed from the files: features.py, record.py and keep.py.

    python test_facts.py --data DATA --day 2004-11-01
    python test_facts.py --data DATA --day 2020-06-01 --milestones LOCKED/milestones.parquet --tmp LOCKED/tmp/test_facts

It cuts the files at the day and builds the facts of the two months before it from both. A fact that reads a later event differs.
On this day 102 filings are of owners with an abandoned case that was allowed only later, after a revival: a trap features.py once fell in.
"""
import argparse
import os

import facts
from lib import connect

p = argparse.ArgumentParser()
p.add_argument('--data', required=True)
p.add_argument('--day', required=True)
p.add_argument('--milestones')
p.add_argument('--tmp')
a = p.parse_args()
day, tm, tmp = f"date '{a.day}'", f'{a.data}/tm', a.tmp or f'{a.data}/tmp/test_facts'
milestones = a.milestones or f'{tm}/milestones.parquet'
cut = f'{tmp}/tm'
os.makedirs(cut, exist_ok=True)
with connect(tmp) as con:
    con.execute(f"copy (select * from read_parquet('{tm}/case.parquet') where filing_dt < {day}) to '{cut}/case.parquet'")
    filed = f"serial_no in (select serial_no from read_parquet('{cut}/case.parquet'))"
    for name in ['owner', 'class', 'design']:
        con.execute(f"copy (select * from read_parquet('{tm}/{name}.parquet') where {filed}) to '{cut}/{name}.parquet'")
    dates = [c[0] for c in con.execute(f"describe select * from read_parquet('{milestones}')").fetchall() if c[0].endswith('_dt') and c[0] != 'filing_dt']
    masked = ', '.join(f'case when {c} < {day} then {c} end {c}' for c in dates)
    con.execute(f"copy (select serial_no, filing_dt, {masked} from read_parquet('{milestones}') where {filed}) to '{cut}/milestones.parquet'")
    start = str(con.execute(f'select ({day} - interval 60 day)::date').fetchone()[0])
facts.build(tm, milestones, start, a.day, f'{tmp}/full', tmp)
facts.build(cut, f'{cut}/milestones.parquet', start, a.day, f'{tmp}/cut', tmp)
wrong = {}
with connect(tmp) as con:
    for name in facts.BUILDERS:
        full, less = (f"read_parquet('{tmp}/{side}/{name}.parquet')" for side in ('full', 'cut'))
        columns = [c[0] for c in con.execute(f'describe select * from {full}').fetchall() if c[0] != 'serial_no']
        # A sum of weights that fade can differ in its last digits with the order it is added in.
        same = [f'(x."{c}" is not distinct from y."{c}" or abs(try_cast(x."{c}" as double) - try_cast(y."{c}" as double)) <= 1e-6 * (1 + abs(try_cast(x."{c}" as double))))' for c in columns]
        n, *bad = con.execute(f"select count(*), {', '.join(f'count(*) filter (not coalesce({s}, false))' for s in same)} from {full} x left join {less} y using (serial_no)").fetchone()
        assert n, f'{name} has no rows'
        wrong |= {f'{name}.{c}': b for c, b in zip(columns, bad) if b}
        print(f'{name}: {n} rows, {len(columns)} facts')
assert not wrong, f'rows that changed when later events were removed: {wrong}'
print('none changed')
