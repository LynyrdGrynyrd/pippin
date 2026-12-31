"""The rule that turns "batteries" into battery is written three times: words.stem, words.STEM in SQL, and `singular` in the app. They must agree.

    python test_words.py --data DATA      (needs Node: it asks the app's own code through app_odds.ts)
"""
import argparse
import json
import pathlib
import subprocess

import pandas as pd

from lib import connect
from words import SAME, STEM, stem, term_of

ROOT = pathlib.Path(__file__).resolve().parents[2]


def app_odds(table, cases):
    out = subprocess.run(['npx', 'tsx', 'scripts/launch-odds/app_odds.ts'], cwd=ROOT, input=json.dumps({'table': table, 'cases': cases}), capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--data', required=True)
    a = p.parse_args()
    with connect(f'{a.data}/tmp') as con:
        con.register('extra', pd.DataFrame({'w': [*SAME, *SAME.values(), 'glass', 'bus', 'tennis', 'ties', 'pies', 'ies', 'cookies', 'cookie', 'watches', 'boxes', 'axes', 'gas', 'as', 's']}))
        rows = con.execute(f"""with w as (select unnest(regexp_extract_all(lower(text), '[a-z]+')) w from read_parquet('{a.data}/tm/goods.parquet') where hash(serial_no) % 10 = 0),
            r as (select w from w group by w having count(*) >= 3 union select w from extra) select w, {STEM} from r order by w""").fetchall()
    assert len(rows) > 10000, len(rows)
    wrong = [(w, s, stem(w)) for w, s in rows if s != stem(w)]
    assert not wrong, f'SQL and Python differ: {wrong[:20]}'
    # One word with one point, in a table of its own: the app's odds move only if it finds that word.
    empty = {'version': '', 'questions': [], 'counted': [], **{k: {'base': 0, 'average': 0, 'names': 0, 'filed': [0, 0], 'points': {}} for k in ('launch', 'survival')}}
    odds = app_odds(empty, [{'answers': {}, 'what': w, 'described': {'words': {s: [100, None]}, 'same': {}}} for w, s in rows])
    wrong = [(w, s) for (w, s), o in zip(rows, odds) if not (o['launch'] > 0.7 and o['survival'] == 0.5)]
    assert not wrong, f'the app and Python differ: {wrong[:20]}'
    assert term_of(['battery', 'batteries', 'cables'], {'words': {'battery': 30, 'cable': -10}, 'same': {}}) == 0.2 / 2 ** 0.5
    print(f'{len(rows)} words, the same in SQL, Python and the app')
