"""The first trial's launch model, rebuilt on facts of the filing day, as something to beat. Not shipped.

    python first_trial.py --data DATA --origin 2018-01-01 [--with-flags]

Boosted trees on what the first trial used, less the length of the goods text and the number of classes, which are cut when use is
proved. The first trial also used whether a lawyer is named and the standard-character flag, which can be filled in after launch:
--with-flags adds them back, to show how much of its score they carried. Training rows are the names filed 5.5 to 11.5 years before
the origin, so that slow launches are in as often as quick ones. The last year picks the number of trees; all rows then train the model.
Writes DATA/models/launch_first_trial_<year>.json, or launch_first_trial_flags_<year>.json.
"""
import argparse
import json

import lightgbm as lgb

from rows import finished_rows
from trees import describe, matrix

FACTS = ['primary_class', 'entity', 'country', 'state', 'n_owners', 'mark_draw_cd', 'color', 'collective', 'mark_len', 'mark_words', 'mark_digit', 'prior_filed', 'owner_age', 'filed_1y']
FLAGS = 'x.*, cf.attorney_name is not null has_attorney, coalesce(cf.std_char_claimed_in, false) std_char'
PARAMS = dict(objective='binary', learning_rate=0.1, num_leaves=63, min_data_in_leaf=200, feature_fraction=0.7, bagging_fraction=0.8, bagging_freq=1,
              lambda_l2=5.0, cat_smooth=50, cat_l2=20, max_bin=127, num_threads=2, verbosity=-1, seed=7)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--data', required=True)
    p.add_argument('--origin', required=True)
    p.add_argument('--with-flags', action='store_true')
    a = p.parse_args()
    train = finished_rows(a.data, a.origin, FLAGS if a.with_flags else 'x.*')
    model = describe(train, FACTS + ['has_attorney', 'std_char'] * a.with_flags)
    X, y, last = matrix(train, **model), train.y.to_numpy(), (train.filing_dt.dt.year == train.filing_dt.dt.year.max()).to_numpy()
    probe = lgb.train(PARAMS, lgb.Dataset(X[~last], y[~last], free_raw_data=False), 1500, valid_sets=[lgb.Dataset(X[last], y[last])], callbacks=[lgb.early_stopping(60, verbose=False)])
    rounds = int(probe.best_iteration * 1.1)
    model['trees'] = lgb.train(PARAMS, lgb.Dataset(X, y), rounds).model_to_string()
    with open(f'{a.data}/models/launch_first_trial{"_flags" * a.with_flags}_{a.origin[:4]}.json', 'w') as f:
        json.dump({'target': 'launch', 'origin': a.origin, **model}, f)
    print(json.dumps({'origin': a.origin, 'flags': a.with_flags, 'names': len(train), 'trees': rounds}))
