"""A filing's facts must not change when everything after its filing day is removed from the files.

    python test_features.py --data work/tm --milestones work/tm/milestones.parquet --day 2012-06-01 --tmp /some/dir
"""
import argparse
import os

import duckdb

from features import build

p = argparse.ArgumentParser()
p.add_argument('--data', required=True)
p.add_argument('--milestones', required=True)
p.add_argument('--day', required=True)
p.add_argument('--tmp', required=True)
a = p.parse_args()
day = f"date '{a.day}'"
window = f"{day} - interval 60 day"


def connect():
    con = duckdb.connect()
    con.execute(f"set memory_limit='5GB'; set threads=2; set temp_directory='{a.tmp}'; set preserve_insertion_order=false")
    return con


cut = os.path.join(a.tmp, 'cut')
os.makedirs(cut, exist_ok=True)
con = connect()
con.execute(f"copy (select * from read_parquet('{a.data}/case.parquet') where filing_dt < {day}) to '{cut}/case.parquet'")
for name in ['owner', 'class']:
    con.execute(f"copy (select * from read_parquet('{a.data}/{name}.parquet') where serial_no in (select serial_no from read_parquet('{cut}/case.parquet'))) to '{cut}/{name}.parquet'")
dates = [c[0] for c in con.execute(f"describe select * from read_parquet('{a.milestones}')").fetchall() if c[0].endswith('_dt') and c[0] != 'filing_dt']
masked = ', '.join(f"case when {c} < {day} then {c} end {c}" for c in dates)
con.execute(f"copy (select * exclude ({', '.join(dates)}), {masked} from read_parquet('{a.milestones}') where serial_no in (select serial_no from read_parquet('{cut}/case.parquet'))) to '{cut}/milestones.parquet'")
start = con.execute(f"select cast({window} as date)").fetchall()[0][0]
build(connect(), a.data, a.milestones, str(start), a.day, f'{a.tmp}/full.parquet')
build(connect(), cut, f'{cut}/milestones.parquet', str(start), a.day, f'{a.tmp}/cut.parquet')
n = con.execute(f"select count(*) from read_parquet('{a.tmp}/full.parquet')").fetchall()[0][0]
gone = con.execute(f"select count(*) from (select * from read_parquet('{a.tmp}/full.parquet') except all select * from read_parquet('{a.tmp}/cut.parquet'))").fetchall()[0][0]
assert n > 0 and gone == 0, f'{gone} of {n} rows changed when later facts were removed'
print(f'{n} rows, none changed')
