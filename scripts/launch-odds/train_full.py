"""Train the launch odds on outcomes known before an origin, and forecast the two years after it.

Training rows are mature cohorts: filed 5.5 to `--years` + 5.5 years before the origin, so that slow launches are in as
often as quick ones. The most recent mature year picks the number of trees; all rows then train the final model.

    python train_full.py --features X.parquet --labels labels.parquet --origin 2016-01-01 --out forecast.parquet
"""
import argparse
import json

import duckdb
import lightgbm as lgb
import numpy as np

CATEGORICAL = ['entity', 'country', 'state', 'mark_draw_cd', 'primary_class']
DROP = {'serial_no', 'filing_dt', 'owner_key', 'goods_hash', 'launched', 'cleared', 'survived_7_5', 'registration_dt', 'is_divided_child'}


def add_shares(df):
    """Shares with a small prior, so one launch out of one does not read as certainty."""
    decided = df.prior_itu_reg + df.prior_itu_unused
    df['launch_share'] = (df.prior_itu_reg + 1) / (decided + 2)
    decided3 = df.itu_reg_3y + df.itu_unused_3y
    df['launch_share_3y'] = (df.itu_reg_3y + 1) / (decided3 + 2)
    df['itu_open'] = df.prior_itu - df.prior_itu_reg - df.prior_itu_dead
    df['use_share'] = (df.prior_use + 1) / (df.prior_filed + 2)
    df['class_share'] = (df.class_reg + 1) / (df.class_reg + df.class_unused + 2)
    df['mean_lag'] = np.where(df.prior_itu_reg > 0, df.prior_lag / df.prior_itu_reg.clip(lower=1), np.nan)
    return df


def load(features, labels, where):
    con = duckdb.connect()
    con.execute("set memory_limit='4GB'; set threads=2")
    join = f"join read_parquet('{labels}') l using (serial_no)" if labels else ''
    cols = ', l.launched::int launched, l.cleared, l.survived_7_5::int survived_7_5, l.registration_dt' if labels else ''
    df = con.execute(f"select x.*{cols} from read_parquet('{features}') x {join} where {where}").df()
    return add_shares(df)


PARAMS = dict(objective='binary', learning_rate=0.1, num_leaves=63, min_data_in_leaf=200, feature_fraction=0.7,
              bagging_fraction=0.8, bagging_freq=1, lambda_l2=5.0, cat_smooth=50, cat_l2=20, max_bin=127, num_threads=0, verbosity=-1, seed=7)


def fit(train, origin_year, features, params=PARAMS, max_rounds=1500):
    cats = [c for c in CATEGORICAL if c in features]
    levels = {c: sorted(train[c].dropna().unique()) for c in cats}

    def matrix(df):
        X = df[features].copy()
        for c in cats:
            X[c] = X[c].astype('category').cat.set_categories(levels[c])
        for c in X.columns:
            if X[c].dtype == bool or X[c].dtype == object:
                X[c] = X[c].astype(float)
        return X

    last = train.filing_dt.dt.year == train.filing_dt.dt.year.max()
    X = matrix(train)
    y = train.launched.to_numpy()
    probe = lgb.train(params, lgb.Dataset(X[~last], y[~last], free_raw_data=False), max_rounds,
                      valid_sets=[lgb.Dataset(X[last], y[last])], callbacks=[lgb.early_stopping(60, verbose=False)])
    rounds = probe.best_iteration
    model = lgb.train(params, lgb.Dataset(X, y), int(rounds * 1.1))
    return model, matrix, rounds


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--features', required=True)
    p.add_argument('--labels', required=True)
    p.add_argument('--origin', required=True)
    p.add_argument('--years', type=int, default=6)
    p.add_argument('--only', help='comma-separated feature list')
    p.add_argument('--drop', default='', help='comma-separated features to leave out')
    p.add_argument('--out', required=True)
    a = p.parse_args()
    o = f"date '{a.origin}'"
    train = load(a.features, a.labels, f"cleared and not l.is_divided_child and l.outcome_known_dt < {o} and x.filing_dt < {o} - interval 66 month and x.filing_dt >= {o} - interval 66 month - interval {a.years} year")
    test = load(a.features, a.labels, f"cleared and x.filing_dt >= {o} and x.filing_dt < {o} + interval 2 year")
    features = a.only.split(',') if a.only else [c for c in train.columns if c not in DROP and c not in a.drop.split(',')]
    model, matrix, rounds = fit(train, a.origin, features)
    test['p'] = model.predict(matrix(test))
    test[['serial_no', 'p']].to_parquet(a.out)
    gain = sorted(zip(features, model.feature_importance('gain')), key=lambda x: -x[1])
    total = sum(g for _, g in gain)
    print(json.dumps({'train': len(train), 'test': len(test), 'rounds': rounds, 'top': [(f, round(100 * g / total, 1)) for f, g in gain[:18]]}))
