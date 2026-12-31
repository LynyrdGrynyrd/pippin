"""Say whether two folders of tables are the same, column by column. It prints equal or not equal, never a value, a count or a rate.

    python compare.py --a DATA/tm --b OTHER/tm
"""
import argparse
import pathlib

from lib import connect

p = argparse.ArgumentParser()
p.add_argument('--a', required=True)
p.add_argument('--b', required=True)
p.add_argument('--tmp', default='.')
a = p.parse_args()
A, B = ({f.stem: f for f in sorted(pathlib.Path(x).glob('*.parquet'))} for x in (a.a, a.b))
con = connect(a.tmp)
for name in sorted(A.keys() | B.keys()):
    if name not in A or name not in B:
        print(f'{name}: only in {"b" if name in B else "a"}')
        continue
    ca, cb = ([r[0] for r in con.execute(f"describe select * from read_parquet('{t[name]}')").fetchall()] for t in (A, B))
    # A sum of row hashes does not turn on the order of the rows. The serial number ties each value to its filing.
    both = [c for c in ca if c in cb]
    key = 'serial_no' if 'serial_no' in both else both[0]
    sums = ', '.join(f"sum(hash({key}, \"{c}\"::varchar)::hugeint)" for c in both)
    x, y = (con.execute(f"select count(*), {sums} from read_parquet('{t[name]}')").fetchone() for t in (A, B))
    print(f"{name}: rows {'equal' if x[0] == y[0] else 'NOT EQUAL'}")
    for c, u, v in zip(both, x[1:], y[1:]):
        print(f"  {c}: {'equal' if u == v else 'NOT EQUAL'}")
    for label, only in (('a', set(ca) - set(cb)), ('b', set(cb) - set(ca))):
        if only:
            print(f"  only in {label}: {', '.join(sorted(only))}")
