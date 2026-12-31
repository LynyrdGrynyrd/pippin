"""An upper mark for the card: boosted trees on every allowed filing-day fact. Not shipped.

    python trees.py --data DATA --target launch --origin 2018-01-01
    python trees.py --data DATA --target survival --origin 2013-01-01

Writes DATA/models/<target>_trees_<year>.json. Launch trains in two rounds. The first trees learn from known fates, weighted as rows.py
says. The second learn from every name of the window, where a name still open counts as launched with the odds of names open that
long, moved half as far as the first trees say its facts would. forecast.py then adds the card's word term.
Survival adds one fact, a score for the words of the goods text, learned on other owners' filings.
"""
import argparse
import json

import lightgbm as lgb
import numpy as np
from scipy import sparse
from sklearn.linear_model import LogisticRegression

from lib import curve, logit, shift_to
from rows import launch_rows, registered_rows
from words import word_matrix

COLUMNS = {'launch': 'x.*, r.* exclude (serial_no)', 'survival': 'x.* exclude (color), k.* exclude (serial_no)'}
CATEGORICAL = {'entity', 'country', 'state', 'mark_draw_cd', 'primary_class', 'dsg_first'}
NOT_FACTS = {'serial_no', 'filing_dt', 'owner_key', 'is_divided_child', 'y', 'followed', 'took', 'weight', 'open_odds', 'newest'}
COMMON = dict(bagging_fraction=0.8, bagging_freq=1, feature_fraction=0.5, max_bin=127, num_threads=2, verbosity=-1, seed=7)
LAUNCH = dict(objective='cross_entropy', learning_rate=0.07, num_leaves=31, min_data_in_leaf=300, lambda_l2=5.0, cat_smooth=50, cat_l2=20, **COMMON)
SURVIVAL = dict(objective='binary', learning_rate=0.04, num_leaves=15, min_data_in_leaf=400, lambda_l2=20.0, cat_smooth=100, cat_l2=50, **COMMON)
PULL_WHILE_OPEN = 0.5
OWNER_FOLDS = 4


def part(yes, no):
    """A share with a small prior, so one out of one does not read as certainty."""
    return (yes + 1) / (yes + no + 2)


def add_facts(df, target):
    df['launch_share'] = part(df.prior_itu_used, df.prior_itu_unused)
    df['itu_open'] = df.prior_itu - df.prior_itu_used - df.prior_itu_dead
    df['use_share'] = part(df.prior_use, df.prior_filed - df.prior_use)
    df['class_share'] = part(df.class_used, df.class_unused)
    df['mean_lag'] = np.where(df.prior_itu_used > 0, df.prior_lag / df.prior_itu_used.clip(lower=1), np.nan)
    if target == 'launch':
        df['launch_share_3y'] = part(df.itu_used_3y, df.itu_unused_3y)
        df['city_share'] = (df.city_used_w + 5) / (df.city_used_w + df.city_lapsed_w + 10)
        df['o_used_of_allowed'] = np.where(df.o_allowed > 0, (df.o_used + 1) / (df.o_allowed + 2), np.nan)
        df['o_ext_share'] = np.where(df.o_allowed > 0, df.o_ext / df.o_allowed.clip(lower=1), np.nan)
        df['o_launch_rate'] = np.where(df.o_filed_5y > 0, df.o_used_5y / df.o_filed_5y.clip(lower=1), np.nan)
        df['o_share_w'] = (df.o_used_w + 0.5) / (df.o_used_w + df.o_lapsed_w + 1)
        df['fam_share'] = part(df.fam_used, df.fam_lapsed)
        # Cancellations are blank for filings from 2013 on in the tables modellers may read, and full in the locked ones.
        return df.drop(columns='prior_cancelled')
    for name in ['old', 'old_itu', 'old_class']:
        df[f'{name}_share'] = part(df[f'{name}_reg'] - df[f'{name}_lost'], df[f'{name}_lost'])
    df['old_share_5y'] = part(df.old_reg_5y - df.old_lost_5y, df.old_lost_5y)
    df['cancelled_share'] = part(df.prior_cancelled, df.prior_reg - df.prior_cancelled)
    return df


def matrix(df, facts, levels):
    X = df[facts].copy()
    for c in facts:
        X[c] = X[c].astype('category').cat.set_categories(levels[c]) if c in levels else X[c].astype(float)
    return X


def predict(model, df):
    return lgb.Booster(model_str=model['trees']).predict(matrix(df, model['facts'], model['levels']))


def describe(df, facts=None):
    facts = facts or [c for c in df.columns if c not in NOT_FACTS]
    return {'facts': facts, 'levels': {c: sorted(df[c].dropna().unique()) for c in facts if c in CATEGORICAL}}


def launch(data, origin):
    train = add_facts(launch_rows(data, origin, COLUMNS['launch'], keep_open=True), 'launch')
    model = describe(train)
    X, y, w = matrix(train, **model), train.y.to_numpy(float), train.weight.to_numpy()
    waiting = np.isnan(y)
    level = np.average(y[~waiting], weights=w[~waiting])
    odds = train.open_odds.to_numpy()[waiting]
    del train
    first = lgb.train(LAUNCH, lgb.Dataset(X[~waiting], y[~waiting], weight=w[~waiting]), 250)
    y[waiting] = curve(logit(odds) + PULL_WHILE_OPEN * (logit(first.predict(X[waiting])) - logit(level)))
    return model | {'trees': lgb.train(LAUNCH, lgb.Dataset(X, y), 500).model_to_string()}, len(y)


def word_score(words, data, df):
    X, _ = word_matrix(data, df.serial_no.to_numpy(), words['words'])
    return scaled(X, np.array(words['rarity'])) @ np.array(words['weights'])


def scaled(X, rarity):
    """A rare word counts for more, and each filing's words have length one, so a long list does not count for more than a short one."""
    X = X @ sparse.diags_array(rarity)
    return sparse.diags_array(1 / np.maximum(np.sqrt(np.asarray(X.multiply(X).sum(1)).ravel()), 1e-9)).tocsr() @ X


def survival(data, origin):
    train = add_facts(registered_rows(data, origin, COLUMNS['survival'], years=5.5), 'survival')
    y = train.y.to_numpy()
    X, vocabulary = word_matrix(data, train.serial_no.to_numpy())
    rarity = np.log((1 + len(y)) / (1 + np.asarray(X.sum(0)).ravel())) + 1
    W = scaled(X, rarity)
    fold, score = (train.owner_key.to_numpy() % OWNER_FOLDS).astype(int), np.zeros(len(y))
    by_words = lambda rows: LogisticRegression(alpha=1.0, max_iter=200).fit(W[rows], y[rows])
    for f in range(OWNER_FOLDS):
        score[fold == f] = W[fold == f] @ by_words(np.flatnonzero(fold != f)).coef_[0]
    train['word_score'] = score
    model = describe(train)
    model['trees'] = lgb.train(SURVIVAL, lgb.Dataset(matrix(train, **model), y), 300).model_to_string()
    model['words'] = {'words': vocabulary, 'rarity': rarity.tolist(), 'weights': by_words(np.arange(len(y))).coef_[0].tolist()}
    new = train[train.newest].copy()
    new['word_score'] = word_score(model['words'], data, new)
    # Same trees, latest level: the registrations decided in the last year before the origin set the constant.
    model['shift'] = shift_to(logit(predict(model, new)), new.y.mean())
    return model, len(y)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--data', required=True)
    p.add_argument('--target', choices=['launch', 'survival'], required=True)
    p.add_argument('--origin', required=True)
    a = p.parse_args()
    model, names = {'launch': launch, 'survival': survival}[a.target](a.data, a.origin)
    with open(f'{a.data}/models/{a.target}_trees_{a.origin[:4]}.json', 'w') as f:
        json.dump({'target': a.target, 'origin': a.origin, **model}, f)
    gain = lgb.Booster(model_str=model['trees']).feature_importance('gain')
    top = [(model['facts'][i], round(100 * float(gain[i] / gain.sum()), 1)) for i in np.argsort(-gain)[:15]]
    print(json.dumps({'target': a.target, 'origin': a.origin, 'names': names, 'facts': len(model['facts']), 'top': top}))
