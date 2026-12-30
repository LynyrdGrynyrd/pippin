"""The questions Pippin can ask about a planned product, as bins of the filing-day facts in features.py.

Someone choosing projects can answer each one without looking anything up. The odds table holds one value for every
combination of answers, so the app needs no model code.
"""
import numpy as np
import pandas as pd

HISTORY = ['0', '1-4', '5-19', '20-99', '100-499', '500+']
RECORD = ['none decided', 'under 25%', '25-49%', '50-74%', '75% or more']
TOGETHER = ['1', '2', '3-5', '6+']
BRAND = ['new name', 'extends a name in use']
OWNER = ['US company', 'US person', 'company abroad', 'person abroad']


def product_type(primary_class):
    """The international class, 1-45; 0 for certification marks and old US classes."""
    c = pd.to_numeric(primary_class, errors='coerce').fillna(0).to_numpy().astype(int)
    return np.where((c >= 1) & (c <= 45), c, 0)


def answers(df):
    """Integer codes for each question; the order of each list above."""
    out = {}
    out['product_type'] = product_type(df.primary_class)
    out['history'] = np.digitize(df.prior_filed, [1, 5, 20, 100, 500])
    decided = (df.prior_itu_reg + df.prior_itu_unused).to_numpy()
    share = df.prior_itu_reg.to_numpy() / np.maximum(decided, 1)
    out['record'] = np.where(decided == 0, 0, 1 + np.digitize(share, [0.25, 0.5, 0.75]))
    out['together'] = np.digitize(df.same_day_goods, [2, 3, 6])
    out['brand'] = (df.word_reg > 0).astype(int).to_numpy()
    person = (df.entity == '01').to_numpy()
    abroad = (df.country.fillna('US') != 'US').to_numpy()
    out['owner'] = person.astype(int) + 2 * abroad.astype(int)
    return out


SIZES = {'product_type': 46, 'history': len(HISTORY), 'record': len(RECORD), 'together': len(TOGETHER), 'brand': len(BRAND), 'owner': len(OWNER)}
# More launches on record never lowers the odds, and more names filed at once never raises them.
MONOTONE = {'record': 0, 'together': -1, 'brand': 0}
