"""Build the filing-day facts of every filing made before the product was on sale, from the tables extract.py wrote.

    python facts.py --data DATA --from 1994-01-01 --to 2018-01-01
    python facts.py --data DATA --from 2018-01-01 --to 2022-01-01 --milestones LOCKED/milestones.parquet --out LOCKED/facts

Writes features.parquet, record.parquet and keep.parquet, one row per filing in each, to --out (DATA/facts unless given).
--milestones holds the dated events of other cases; a filing's facts use only those before its filing day (test_facts.py).
"""
import argparse
import os

import features
import keep
import record
from lib import connect

BUILDERS = {'features': features, 'record': record, 'keep': keep}


def build(tm, milestones, start, end, out, tmp, memory='5GB', threads=2):
    for folder in (out, tmp):
        os.makedirs(folder, exist_ok=True)
    for name, module in BUILDERS.items():
        with connect(tmp, memory, threads) as con:
            module.build(con, tm, milestones, start, end, f'{out}/{name}.parquet')


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--data', required=True)
    p.add_argument('--milestones', help='DATA/tm/milestones.parquet unless given')
    p.add_argument('--from', dest='start', required=True)
    p.add_argument('--to', dest='end', required=True)
    p.add_argument('--out')
    p.add_argument('--memory', default='5GB')
    p.add_argument('--threads', type=int, default=2)
    a = p.parse_args()
    build(f'{a.data}/tm', a.milestones or f'{a.data}/tm/milestones.parquet', a.start, a.end, a.out or f'{a.data}/facts', f'{a.out or a.data}/tmp', a.memory, a.threads)
