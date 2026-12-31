"""The card must give the model's odds, and the app must give the card's.

    python test_card.py --data DATA --launch 2018-01-01 --survival 2013-01-01      (needs Node, as test_words.py)

1. The kept card, with its points rounded and centred, against the regression fitted again on the same filings.
2. The app's own code, on the tables app_table.py makes of the kept cards and word lists, against forecast.py's arithmetic, on what 4,000
   real filings answer and describe. The app has no answer for an unclear product type, so those are left out.
"""
import argparse
import json
import pathlib
import subprocess
import sys

import numpy as np

from app_table import COMPANY, NAME
from card import design, launch_fit, log_odds, survival_fit
from lib import connect, curve
from questions import FACTS, answers
from rows import rows_to_forecast
from test_words import app_odds
from words import term_of, typed_words

p = argparse.ArgumentParser()
p.add_argument('--data', required=True)
p.add_argument('--launch', required=True)
p.add_argument('--survival', required=True)
a = p.parse_args()
origins, models = {'launch': a.launch, 'survival': a.survival}, f'{a.data}/models'
paths = {f'{t}{end}': f'{models}/{t}_{name}_{origins[t][:4]}.json' for t in origins for end, name in (('', 'card'), ('-words', 'words'))}
kept = {k: json.loads(pathlib.Path(v).read_text()) for k, v in paths.items()}

for target, refit in (('launch', launch_fit), ('survival', survival_fit)):
    df, w, ids, pairs, q, model = refit(a.data, origins[target])
    z, exact = log_odds(kept[target], q), model.decision_function(design(q, ids, pairs))
    # The survival card's level is moved to the last year's, by one constant.
    move = np.median(z - exact) if target == 'survival' else 0.0
    off = np.abs(curve(z) - curve(exact + move)).max()
    assert off < 0.003, f'{target}: the rounded card is off by {off:.4f}'
    print(f'{target}: {len(df)} filings, the rounded card is within {off:.4f} of the regression')

out = pathlib.Path(a.data, 'tmp', 'test_card')
out.mkdir(parents=True, exist_ok=True)
table = [sys.executable, '-BEs', str(pathlib.Path(__file__).with_name('app_table.py'))]
for k, v in paths.items():
    table += [f'--{k}', v]
subprocess.run([*table, '--features', f'{a.data}/facts/features.parquet', '--labels', f'{a.data}/tm/labels.parquet', '--version', 'test', '--out', str(out)], check=True)
app = json.loads((out / 'launch-odds-table.json').read_text()) | {'described': json.loads((out / 'launch-odds-words.json').read_text())}
with connect(f'{a.data}/tmp') as con:
    last = con.execute(f"select max(filing_dt)::varchar from read_parquet('{a.data}/facts/features.parquet')").fetchone()[0]
df = rows_to_forecast(a.data, f'{int(last[:4]) - 1}-01-01', FACTS)
q = answers(df)
pick = np.sort(np.random.default_rng(1).choice(np.flatnonzero(q['product'] > 0), 4000, replace=False))
q, typed = q.iloc[pick].reset_index(drop=True), typed_words(a.data, df.serial_no.iloc[pick].tolist())
ids = {key: (id_, [i for i, _ in given]) for id_, _, key, given in COMPANY + NAME}
cases = []
for row, said in zip(q.to_dict('records'), typed):
    cases.append({'answers': {ids[k][0]: ids[k][1][v - (k == 'product')] for k, v in row.items()}, 'what': ' '.join(said)})
odds = app_odds(app, cases)
for target in origins:
    ours = curve(log_odds(kept[target], q) + np.array([term_of(said, kept[f'{target}-words']) for said in typed]))
    theirs = np.array([o[target] for o in odds])
    off = np.abs(ours - theirs).max()
    assert off < 1e-9, f'{target}: the app is off by {off:.4f} on {(np.abs(ours - theirs) > 1e-9).sum()} of {len(cases)} filings'
    print(f'{target}: the app gives the same odds for {len(cases)} filings, from {theirs.min():.2f} to {theirs.max():.2f}')
