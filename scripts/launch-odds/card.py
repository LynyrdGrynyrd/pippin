"""Fit the card the app ships: points for each answer in questions.py, and a list of words with a weight each.

    odds = 1 / (1 + exp(-(base + points of each answer + points of each pair + what the words add)))

    python card.py --data DATA --target launch --origin 2018-01-01
    python card.py --data DATA --target survival --origin 2013-01-01

Writes DATA/models/<target>_card_<year>.json and <target>_words_<year>.json. The rounded card is what forecast.py scores.

Launch: names allowed in the eight years before the origin, weighted as rows.py says, so `base` stands at their level.
Survival: names registered 7 to 10 years before the origin. The rate moves, so the names decided in the last year set the level,
after the words are in.
"""
import argparse
import json

import numpy as np
import pandas as pd
from scipy import sparse
from sklearn.linear_model import LogisticRegression

from lib import curve, logit, shift_to
from questions import FACTS, QUESTIONS, SIZES, answers
from rows import finished_rows, launch_rows, registered_rows
from words import fit_words, terms

LAUNCH = [q for q in QUESTIONS if q != 'kept']  # few filers have a registration that old, and it adds nothing to the launch odds
PAIRS = [('history', 'same_day'), ('history', 'record'), ('history', 'logo'), ('history', 'company')]
# A pair has to show more before it moves: its columns are scaled down, which penalises them (1 / scale squared) times as much.
PAIR_SCALE = 0.5


def design(q, ids, pairs):
    n = np.arange(len(q))
    blocks = [sparse.csr_matrix((np.ones(len(q)), (n, q[i])), shape=(len(q), SIZES[i])) for i in ids]
    blocks += [sparse.csr_matrix((np.full(len(q), PAIR_SCALE), (n, q[a] * SIZES[b] + q[b])), shape=(len(q), SIZES[a] * SIZES[b])) for a, b in pairs]
    return sparse.hstack(blocks).tocsr()


def fit(df, w, ids, pairs, ridge):
    q = answers(df)
    return q, LogisticRegression(alpha=ridge, max_iter=500).fit(design(q, ids, pairs), df.y.to_numpy(int), sample_weight=w)


def launch_fit(data, origin):
    df = launch_rows(data, origin, FACTS)
    w = df.weight.to_numpy()
    return df, w, LAUNCH, PAIRS, *fit(df, w, LAUNCH, PAIRS, ridge=5.0)


def survival_fit(data, origin):
    df = registered_rows(data, origin, FACTS, years=3)
    w = np.ones(len(df))
    return df, w, list(QUESTIONS), [], *fit(df, w, list(QUESTIONS), [], ridge=20.0)


def make_card(target, origin, df, w, ids, pairs, q, model):
    """The points per question have weighted mean 0, and so has each row and column of a pair. `filed` leaves out the first and last 1%:
    a few names wait ten years and more for their allowance."""
    coef, at, base = model.coef_[0], 0, float(model.intercept_[0])
    points, tables = {}, {}
    for i in ids:
        points[i] = coef[at:at + SIZES[i]].copy()
        at += SIZES[i]
    for a, b in pairs:
        t = coef[at:at + SIZES[a] * SIZES[b]].reshape(SIZES[a], SIZES[b]) * PAIR_SCALE
        at += t.size
        n = np.bincount(q[a] * SIZES[b] + q[b], weights=w, minlength=t.size).reshape(t.shape)
        t = np.where(n > 0, t, 0.0)
        # What a pair says about one question alone belongs to that question.
        for _ in range(50):
            r = (t * n).sum(1) / np.maximum(n.sum(1), 1e-9)
            t, points[a] = t - r[:, None], points[a] + r
            c = (t * n).sum(0) / np.maximum(n.sum(0), 1e-9)
            t, points[b] = t - c[None, :], points[b] + c
        tables[a, b] = np.where(n > 0, t, 0.0)
    for i in ids:
        mean = np.average(points[i][q[i]], weights=w)
        points[i], base = points[i] - mean, base + mean
    return {
        'target': target, 'origin': origin, 'names': len(df), 'level': round(float(np.average(df.y, weights=w)), 4),
        'filed': np.quantile(df.filing_dt.dt.year, [0.01, 0.99], method='nearest').astype(int).tolist(), 'base': round(base, 3),
        'questions': {i: {'answers': [{'label': label, 'points': round(float(points[i][k]), 3), 'names': int((q[i] == k).sum())} for k, label in enumerate(QUESTIONS[i])]} for i in ids},
        'pairs': [{'questions': [a, b], 'points': np.round(t, 3).tolist()} for (a, b), t in tables.items()]}


def log_odds(card, q):
    z = np.full(len(q), float(card['base']))
    for i, x in card['questions'].items():
        z += np.array([a['points'] for a in x['answers']])[q[i]]
    for t in card['pairs']:
        a, b = t['questions']
        z += np.array(t['points'])[q[a], q[b]]
    return z


def class_rates(df, w, level):
    """What a plain table by product type would forecast from the same rows and weights, moved to the card's level. Small types lean on the
    overall rate, as if 50 average names were added."""
    c = pd.DataFrame({'class': df.primary_class, 'w': w, 'y': w * df.y}).groupby('class')[['w', 'y']].sum()
    mean = np.average(df.y, weights=w)
    rate = (c.y + 50 * mean) / (c.w + 50)
    rate = curve(logit(rate) + shift_to(logit(rate[df.primary_class.dropna()].to_numpy()), level))
    return {'overall': round(float(level), 5), 'class': rate.round(5).to_dict()}


def launch(data, origin):
    df, w, *rest = launch_fit(data, origin)
    card = make_card('launch', origin, df, w, *rest)
    card['rates'] = class_rates(df, w, np.average(df.y, weights=w))
    old = finished_rows(data, origin, FACTS)
    return card, old, fit_words(data, old, log_odds(card, answers(old)))


def survival(data, origin):
    df, w, *rest = survival_fit(data, origin)
    card = make_card('survival', origin, df, w, *rest)
    old = registered_rows(data, origin, FACTS, years=5.5)
    z = log_odds(card, answers(old))
    words = fit_words(data, old, z + shift_to(z, old.y.mean()))
    new = df[df.newest].reset_index(drop=True)
    z = log_odds(card, answers(new)) + terms(data, new.serial_no.tolist(), words)
    card['level'] = round(float(new.y.mean()), 4)
    card['base'] = round(card['base'] + shift_to(z, new.y.mean()), 3)
    card['rates'] = class_rates(df, w, new.y.mean())
    return card, old, words


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--data', required=True)
    p.add_argument('--target', choices=['launch', 'survival'], required=True)
    p.add_argument('--origin', required=True)
    a = p.parse_args()
    card, old, words = {'launch': launch, 'survival': survival}[a.target](a.data, a.origin)
    for name, value in (('card', card), ('words', {'target': a.target, 'origin': a.origin, 'filings': len(old), **words})):
        with open(f'{a.data}/models/{a.target}_{name}_{a.origin[:4]}.json', 'w') as f:
            json.dump(value, f, separators=(',', ':'))
    print(json.dumps({k: card[k] for k in ('target', 'origin', 'names', 'level', 'filed', 'base')} | {'word filings': len(old), 'words': len(words['words'])}))
