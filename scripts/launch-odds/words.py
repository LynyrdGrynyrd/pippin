"""What the words of a description add to the odds: one weight per word, as a single term beside the points of the questions.

    term = (sum of the weights of the matched words) / sqrt(how many matched), in log-odds; 0 when nothing matches

Trained on what a person would type, not on the legal text: each past filing gives a few of its words, picked at random (1 to 8,
three times). The points of the questions are fitted first and held fixed, so the term holds only what the words add. Owners with
many filings are evened out, and a word must be used by many owners, so no word stands for one company. card.py fits it.

Which words the goods text holds is a fact; how many it holds is not, since the text is cut when use is proved.
"""
import re

import numpy as np
import pandas as pd
import scipy.sparse as sp
from scipy.optimize import minimize

from lib import connect

OWNERS, TOP_SHARE, WORDS, RIDGE, DRAWS, MOST = 50, 0.2, 5000, 300, 3, 8

# "(Based on Intent to Use)" stays in the text of names that were never launched (256 filings, none launched) and goes when use is proved.
CLEAN = r"regexp_replace(lower(text), '\(based on [^)]*\)', ' ', 'g')"
# "batteries" battery, "cookies" and "cookie" both cooky, "watches" watch, "bars" bar; "glass", "bus" and "tennis" stay. This rule, `stem`
# below and `singular` in modules/financials/model/launch-odds.ts must agree (test_words.py).
STEM = r"""case when length(w) > 4 and regexp_matches(w, 'ies?$') then regexp_replace(w, 'ies?$', 'y')
             when length(w) > 4 and regexp_matches(w, '(ss|x|z|ch|sh)es$') then w[:-3]
             when length(w) > 3 and regexp_matches(w, '[^sui]s$') then w[:-2] else w end"""


def stem(w):
    if len(w) > 4 and re.search('ies?$', w):
        return re.sub('ies?$', 'y', w)
    if len(w) > 4 and re.search('(ss|x|z|ch|sh)es$', w):
        return w[:-2]
    return w[:-1] if len(w) > 3 and re.search('[^sui]s$', w) else w


# Words that carry legal drafting or grammar, not what the product is. Nobody types them into a form, and examiners add many of them.
STOP = set("""and for namely of the in to use other or with nature non as an by that all used which not including from on via a at be is are being been their its it such
who whose this these those than thereof therefor therefrom therewith thereto therein thereon same said foregoing aforementioned aforesaid excluding except exclusive exclusively
none any each every both between within without through under over upon about into out off up down only also etc
related relating regarding concerning consisting comprising comprised containing contained provided providing provide featuring purpose article class matter
include included goods good service item mean variety wide range particularly primarily principally mainly especially specifically various different kind type
i ii iii iv vi vii ix xi e g s d t m n o p r c b u v w x y z l k j h f q al et so far made having have has can may will one two three four more most some when where while whether if
classified registered trademark intl international us
you your yours we our ours my me he she they them his her what how etc
intent pursuant applicable comprise""".split())

# Everyday words people type, and the word of the goods lists each one stands for. One that has a weight of its own is left out.
SAME = dict(pair.split(':') for pair in """tv:television app:application smartphone:phone cellphone:phone pc:computer saas:software chatbot:software ai:software webpage:website
ecommerce:online ebook:book podcast:audio sitcom:television movie:film gamer:game videogame:game pill:pharmaceutical med:medicine rx:pharmaceutical doctor:medical dentist:dental
lawyer:legal attorney:legal accountant:accounting realtor:estate realty:estate makeup:cosmetic moisturizer:moisturizing pjs:pajama undies:underwear tee:shirt tshirt:shirt
hoodie:sweatshirt sneaker:shoe scarf:scarves kid:children toddler:children child:children bike:bicycle ebike:bicycle cyclist:bicycle car:automobile auto:automobile puppy:dog
kitten:cat veggie:vegetable booze:alcoholic liquor:alcoholic cocktail:alcoholic soda:drink sweet:candy burger:sandwich takeout:restaurant diner:restaurant pub:restaurant
eatery:restaurant gym:fitness workout:exercise hiker:hiking runner:running golfer:golf traveler:travel couch:sofa fridge:refrigerator lightbulb:bulb glue:adhesive knife:knives
shelf:shelves lens:lenses potato:potatoes tomato:tomatoes vape:cigarette nonprofit:charitable daycare:childcare crypto:currency fintech:financial""".split())


def word_matrix(data, serials, vocabulary=None, least=30):
    """A filing x word matrix, 1 where the goods text holds the word, and its words: those `least` filings use, the commonest first, or the ones given."""
    with connect(f'{data}/tmp', '4GB') as con:
        con.register('f', pd.DataFrame({'serial_no': serials, 'i': np.arange(len(serials))}))
        con.execute(f"""create temp table w as select distinct i, {STEM} w
            from (select i, unnest(regexp_extract_all({CLEAN}, '[a-z]+')) w from read_parquet('{data}/tm/goods.parquet') join f using (serial_no)) where length(w) >= 2""")
        if vocabulary is None:
            vocabulary = [w for w, in con.execute(f'select w from w group by w having count(*) >= {least} order by count(*) desc, w').fetchall()]
        con.register('v', pd.DataFrame({'w': vocabulary, 'j': np.arange(len(vocabulary))}))
        d = con.execute('select i, j from w join v using (w) order by i, j').fetchnumpy()
    return sp.csr_matrix((np.ones(len(d['i']), np.float32), (d['i'], d['j'])), shape=(len(serials), len(vocabulary))), vocabulary


def draw(M, most, seed):
    """One to `most` of each row's words, at random."""
    r = np.random.default_rng(seed)
    n = np.diff(M.indptr)
    row = np.repeat(np.arange(len(n)), n)
    order = np.lexsort((r.random(len(row)), row))
    kept = order[np.arange(len(row)) - np.repeat(M.indptr[:-1], n) < np.repeat(r.integers(1, most + 1, len(n)), n)]
    return sp.csr_matrix((np.ones(len(kept), np.float32), (row[kept], M.indices[kept])), shape=M.shape)


def by_root(M):
    return sp.diags_array((1 / np.sqrt(np.maximum(np.diff(M.indptr), 1))).astype(np.float32)).tocsr() @ M


def word_owners(X, owner):
    """For each word: how many owners use it, and the share of its filings held by the busiest one."""
    names, code = np.unique(owner, return_inverse=True)
    C = X.tocoo()
    pair, n = np.unique(C.col.astype(np.int64) * len(names) + code[C.row], return_counts=True)
    word = pair // len(names)
    top = np.zeros(X.shape[1])
    np.maximum.at(top, word, n)
    return np.bincount(word, minlength=X.shape[1]), top / np.maximum(np.bincount(C.col, minlength=X.shape[1]), 1)


def logistic(X, y, ridge, weight, offset, free):
    """Ridge logistic regression beside a fixed offset, by L-BFGS. The last `free` columns get almost no penalty. Returns the weights without the intercept."""
    n, d = X.shape
    w = weight / weight.mean()
    penalty = np.full(d, float(ridge))
    penalty[-free:] = 1.0
    XT = X.T.tocsr()

    def loss(b):
        z = X @ b[:-1] + b[-1] + offset
        r = w * (1 / (1 + np.exp(-z)) - y)
        value = (w * (np.logaddexp(0, z) - y * z)).sum() + 0.5 * (penalty * b[:-1] ** 2).sum()
        return value / n, np.r_[XT @ r + penalty * b[:-1], r.sum()] / n

    return minimize(loss, np.zeros(d + 1), jac=True, method='L-BFGS-B', options=dict(maxiter=200, maxcor=20, ftol=1e-9, gtol=1e-7)).x[:-1]


def fit_words(data, df, z):
    """Weights in hundredths of log-odds for the words that many owners use, given the log-odds `z` that the questions already say."""
    X, vocabulary = word_matrix(data, df.serial_no.to_numpy())
    owners, top = word_owners(X, df.owner_key.to_numpy())
    content = np.array([w not in STOP for w in vocabulary])
    good = np.flatnonzero(content & (owners >= OWNERS) & (top <= TOP_SHARE))
    ids = np.sort(good[np.argsort(-owners[good], kind='stable')[:WORDS]])
    X = X[:, ids]
    # An owner with 400 filings should not decide what a word means: its filings count 20 in all.
    weight = df.groupby('owner_key').serial_no.transform('size').to_numpy() ** -0.5
    # How many words there are is fitted beside them and left out, so the words cannot stand for a long or a cut list.
    parts = []
    for seed in range(DRAWS):
        M = draw(X, MOST, seed)
        count = sp.csr_matrix((np.ones(len(df), np.float32), (np.arange(len(df)), np.diff(M.indptr))), shape=(len(df), MOST + 1))
        parts.append(sp.hstack([by_root(M), count]))
    b = logistic(sp.vstack(parts).tocsr(), np.tile(df.y.to_numpy(), DRAWS), RIDGE, np.tile(weight, DRAWS), np.tile(z, DRAWS), MOST + 1)
    words = {vocabulary[i]: int(v) for i, v in zip(ids, np.round(100 * b[:len(ids)]))}
    same = {stem(k): stem(v) for k, v in SAME.items() if stem(k) not in words and stem(v) in words}
    return {'words': words, 'same': same}


def term_of(typed, model):
    found = {model['same'].get(w, w) for w in map(stem, typed)} & model['words'].keys()
    return sum(model['words'][w] for w in found) / 100 / len(found) ** 0.5 if found else 0.0


def typed_words(data, serials):
    """A stand-in for what a person would type: two to six words that are not grammar, from one item of the goods text. The pick turns on
    the serial number and the words alone."""
    with connect(f'{data}/tmp', '4GB') as con:
        con.register('f', pd.DataFrame({'serial_no': serials}))
        d = con.execute(f"""
            with goods as (select serial_no, text from read_parquet('{data}/tm/goods.parquet') semi join f using (serial_no)),
              item as (select serial_no, arg_min(txt, hash(serial_no || txt)) txt from (select serial_no, unnest(string_split({CLEAN}, ';')) txt from goods) where regexp_matches(txt, '[a-z]{{2}}') group by serial_no),
              w as (select distinct serial_no, {STEM} w from (select serial_no, unnest(regexp_extract_all(txt, '[a-z]+')) w from item) where length(w) >= 2),
              ranked as (select serial_no, w, row_number() over (partition by serial_no order by hash(serial_no || w)) r from w where not list_contains($stop, w))
            select serial_no, list(w order by r) typed from ranked where r <= 2 + hash(serial_no) % 5 group by serial_no""", {'stop': sorted(STOP)}).fetchall()
    typed = dict(d)
    return [typed.get(s, []) for s in serials]


def terms(data, serials, model):
    return np.array([term_of(typed, model) for typed in typed_words(data, serials)])
