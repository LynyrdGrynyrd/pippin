"""The odds the app shows: one value for every combination of answers in questions.py, learned from mature cohorts.

    python train_table.py --features X.parquet --labels labels.parquet --origin 2016-01-01 --target launch --out forecast.parquet [--table odds.json]
"""
import argparse
import itertools
import json

import lightgbm as lgb
import numpy as np
import pandas as pd

from questions import MONOTONE, SIZES, answers
from train_full import load

PARAMS = dict(objective='binary', learning_rate=0.05, num_leaves=31, min_data_in_leaf=1000, lambda_l2=20.0, cat_smooth=100, cat_l2=50,
              num_threads=2, verbosity=-1, seed=7)
ROUNDS = 250


def training_rows(a):
    o = f"date '{a.origin}'"
    if a.target == 'launch':
        return load(a.features, a.labels, f"cleared and not l.is_divided_child and l.outcome_known_dt < {o} and x.filing_dt < {o} - interval 66 month and x.filing_dt >= {o} - interval 66 month - interval {a.years} year")
    return load(a.features, a.labels, f"cleared and not l.is_divided_child and launched and l.survival_known_dt < {o} and l.registration_dt >= {o} - interval 90 month - interval {a.years} year")


def test_rows(a):
    o = f"date '{a.origin}'"
    extra = '' if a.target == 'launch' else ' and launched'
    return load(a.features, a.labels, f"cleared{extra} and x.filing_dt >= {o} and x.filing_dt < {o} + interval 2 year")


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--features', required=True)
    p.add_argument('--labels', required=True)
    p.add_argument('--origin', required=True)
    p.add_argument('--target', choices=['launch', 'survival'], default='launch')
    p.add_argument('--questions', default=','.join(SIZES))
    p.add_argument('--years', type=int, default=6)
    p.add_argument('--out', required=True)
    p.add_argument('--table')
    a = p.parse_args()
    asked = a.questions.split(',')
    train, test = training_rows(a), test_rows(a)
    y = (train.launched if a.target == 'launch' else train.survived_7_5).astype(int).to_numpy()
    X = pd.DataFrame(answers(train))[asked]
    model = lgb.train(PARAMS | {'monotone_constraints': [MONOTONE.get(q, 0) for q in asked]},
                      lgb.Dataset(X, y, categorical_feature=[q for q in ['product_type', 'owner'] if q in asked]), ROUNDS)
    grid = pd.DataFrame(list(itertools.product(*(range(SIZES[q]) for q in asked))), columns=asked)
    odds = np.round(model.predict(grid), 2)
    shape = [SIZES[q] for q in asked]
    codes = np.ravel_multi_index([answers(test)[q] for q in asked], shape)
    test['p'] = np.clip(odds[codes], 0.01, 0.99)
    test[['serial_no', 'p']].to_parquet(a.out)
    print(json.dumps({'train': len(train), 'rate': round(float(y.mean()), 4), 'cells': len(grid), 'test': len(test)}))
    if a.table:
        n = np.bincount(np.ravel_multi_index([answers(train)[q] for q in asked], shape), minlength=len(grid))
        json.dump({'origin': a.origin, 'questions': asked, 'sizes': shape, 'odds': odds.tolist(), 'n': n.tolist()}, open(a.table, 'w'))
