"""Forecast every filing of the years from an origin with a model kept in DATA/models. It reads no outcome.

    python forecast.py --data DATA --target launch --model card --origin 2016-01-01
    python forecast.py --data DATA --target launch --model trees --origin 2018-01-01 --years 4 --facts LOCKED/facts --out f.parquet

--model is card (what the app ships), trees, first_trial or first_trial_flags. Writes serial_no and p to DATA/forecasts/<target>_<model>_<year>.parquet
unless --out is given. A survival forecast is the odds if the name is registered. The words are a stand-in for what a person would type
(words.typed_words). --rates writes the overall and class rates of the card's own training rows, for score.py --train-rates, and each as a
forecast of its own (<target>_own_overall_<year> and <target>_own_class_<year>); --groups writes where each owner is and how many filings it made before, for score.py --groups.
"""
import argparse
import json

import pandas as pd

from card import log_odds
from lib import curve, logit
from first_trial import FLAGS
from questions import FACTS, QUESTIONS, answers
from rows import rows_to_forecast
from trees import COLUMNS, add_facts, predict, word_score
from words import terms

p = argparse.ArgumentParser()
p.add_argument('--data', required=True)
p.add_argument('--target', choices=['launch', 'survival'], required=True)
p.add_argument('--model', choices=['card', 'trees', 'first_trial', 'first_trial_flags'], required=True)
p.add_argument('--origin', required=True)
p.add_argument('--years', type=int, default=2)
p.add_argument('--facts', help='the folder facts.py wrote; DATA/facts unless given')
p.add_argument('--out')
p.add_argument('--rates')
p.add_argument('--groups')
a = p.parse_args()


def kept(name):
    with open(f'{a.data}/models/{a.target}_{name}_{a.origin[:4]}.json') as f:
        return json.load(f)


model = kept(a.model)
columns = {'card': FACTS, 'trees': COLUMNS[a.target], 'first_trial': 'x.*', 'first_trial_flags': FLAGS}[a.model]
df = rows_to_forecast(a.data, a.origin, columns, a.years, a.facts)
serials = df.serial_no.tolist()
if a.model == 'card':
    q = answers(df)
    z = log_odds(model, q)
    if a.rates:
        with open(a.rates, 'w') as f:
            json.dump(model['rates'], f)
        overall, by_class = model['rates']['overall'], model['rates']['class']
        for name, p_ in (('own_overall', overall), ('own_class', df.primary_class.map(by_class).fillna(overall))):
            pd.DataFrame({'serial_no': serials, 'p': p_}).to_parquet(f'{a.data}/forecasts/{a.target}_{name}_{a.origin[:4]}.parquet')
    if a.groups:
        where = df.country.fillna('US').eq('US').map({True: 'US', False: 'abroad'})
        pd.DataFrame({'serial_no': serials, 'where': where, 'filed_before': q.history.map(dict(enumerate(QUESTIONS['history'])))}).to_parquet(a.groups)
else:
    if a.model == 'trees':
        df = add_facts(df, a.target)
    if 'words' in model:
        df['word_score'] = word_score(model['words'], a.data, df)
    z = logit(predict(model, df)) + model.get('shift', 0)
if a.model == 'card' or (a.model, a.target) == ('trees', 'launch'):
    z = z + terms(a.data, serials, kept('words'))
out = a.out or f'{a.data}/forecasts/{a.target}_{a.model}_{a.origin[:4]}.parquet'
pd.DataFrame({'serial_no': serials, 'p': curve(z)}).to_parquet(out)
print(json.dumps({'out': out, 'filings': len(df)}))
