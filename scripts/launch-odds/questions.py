"""The questions the app asks about a planned product, and how a filing's facts answer each one.

Each question is a list of plain answers; `answers` gives the number of the answer that fits a filing. Nobody needs to look
anything up beyond a count of the company's own earlier trademark filings.
"""
import numpy as np
import pandas as pd

US_PLACES = {'California or Nevada': 'CA NV', 'New York, New Jersey or Pennsylvania': 'NY NJ PA', 'Florida': 'FL', 'the Midwest': 'OH MI IN IL WI MN IA MO ND SD NE KS', 'elsewhere in the US': ''}
ABROAD = {'East Asia': 'JP KR CN HK TW', 'Europe': 'GB IE DE FR IT ES CH NL BE AT SE DK FI NO LU PT GR PL CZ', 'another country': ''}
PLACES = [*US_PLACES, *ABROAD]

QUESTIONS = {
    'product': ['another or unclear'] + [f'class {i}' for i in range(1, 46)],  # the international class of goods and services
    'company': ['a corporation or other company', 'an LLC', 'a person'],
    'place': PLACES,
    'history': ['none', '1 to 4', '5 to 19', '20 to 99', '100 to 499', '500 or more'],  # US filings the owner made before
    'record': ['none settled yet', 'under a quarter', 'a quarter to half', 'half to three quarters', 'three quarters or more'],  # of its settled planned names, the share that went on sale
    'in_use': ['no earlier filings', 'under a tenth', 'a tenth to a third', 'a third to two thirds', 'two thirds or more'],  # share of its filings for names already on sale
    'same_day': ['1', '2', '3 or 4', '5 to 9', '10 or more'],  # filings for planned names that day, this one included
    'logo': ['the name in plain letters', 'a logo or a styled name'],
    'before': ['no', 'yes, for a planned product', 'yes, for a product on sale', 'yes, and gave it up unused'],  # filed this same name before
    'brand': ['no, it is new', "it includes the company's own name", 'it starts with the first word of a name it has registered'],
    'words': ['one', 'two', 'three', 'four', 'five or more'],  # words in the name
    'kept': ['none that old', 'under a quarter', 'a quarter to half', 'half to three quarters', 'three quarters or more', 'all'],  # of its registrations over 7 years old, the share renewed
}
SIZES = {q: len(a) for q, a in QUESTIONS.items()}

# The facts the answers are read from: x is features.parquet, r record.parquet, k keep.parquet.
FACTS = ('x.serial_no, x.filing_dt, x.owner_key, x.primary_class, x.entity, x.country, x.state, x.mark_draw_cd, x.mark_words, x.prior_filed, x.prior_use, x.same_day, x.word_reg, '
         'r.own_name_in_mark, r.o_used, r.o_lapsed, r.sm_all, r.sm_use, r.sm_lapsed, k.old_reg, k.old_lost')


def share(part, whole, edges):
    """0 with nothing to go on, then the share by edges."""
    part, whole = part.to_numpy(float), whole.to_numpy(float)
    return np.where(whole == 0, 0, 1 + np.digitize(part / np.maximum(whole, 1), edges))


def answers(df):
    out = {}
    c = pd.to_numeric(df.primary_class, errors='coerce').fillna(0).to_numpy().astype(int)
    out['product'] = np.where((c >= 1) & (c <= 45), c, 0)
    out['company'] = np.where(df.entity == '01', 2, np.where(df.entity == '16', 1, 0))
    country = df.country.fillna('US')
    state = {s: i for i, x in enumerate(US_PLACES.values()) for s in x.split()}
    abroad = {s: len(US_PLACES) + i for i, x in enumerate(ABROAD.values()) for s in x.split()}
    out['place'] = np.where(country == 'US', df.state.map(state).fillna(len(US_PLACES) - 1), country.map(abroad).fillna(len(PLACES) - 1)).astype(int)
    out['history'] = np.digitize(df.prior_filed, [1, 5, 20, 100, 500])
    # Settled: on sale (a proof of use is on file), or allowed and then abandoned or registered without use.
    out['record'] = share(df.o_used, df.o_used + df.o_lapsed, [0.25, 0.5, 0.75])
    out['in_use'] = share(df.prior_use, df.prior_filed, [0.1, 0.34, 0.67])
    out['same_day'] = np.digitize(df.same_day, [2, 3, 5, 10])
    out['logo'] = (df.mark_draw_cd != '4').astype(int).to_numpy()
    out['before'] = np.where(df.sm_lapsed > 0, 3, np.where(df.sm_use > 0, 2, np.where(df.sm_all > 0, 1, 0)))
    out['brand'] = np.where(df.word_reg > 0, 2, df.own_name_in_mark.fillna(False).astype(int))
    out['words'] = np.digitize(df.mark_words.clip(lower=1), [2, 3, 4, 5])
    out['kept'] = share(df.old_reg - df.old_lost, df.old_reg, [0.25, 0.5, 0.75, 1.0])
    return pd.DataFrame(out).astype(int)
