"""What the scripts share: the database connection, how an owner's name is read, and the arithmetic of odds."""
import time

import duckdb
import numpy as np

SUFFIXES = (
    'INCORPORATED|INC|LLC|L L C|CORPORATION|CORP|COMPANY|CO|LIMITED|LTD|LP|L P|LLP|PLC|GMBH|AG|SA|S A|SAS|SRL|SPA|BV|B V|NV|N V|KG|AB|OY|AS|PTY|PTE|THE|KK|K K|KABUSHIKI KAISHA|HOLDINGS|HOLDING|GROUP|USA|US|INTERNATIONAL'
)
# Two people can share a name, so a person is known by name and place.
OWNER = "case when own_entity_cd = '01' then owner_key(own_name) || '|' || coalesce(state, country, '') else owner_key(own_name) end"


def connect(tmp='.', memory='5GB', threads=2):
    con = duckdb.connect()
    con.execute(f"set memory_limit='{memory}'; set threads={threads}; set temp_directory='{tmp}'; set preserve_insertion_order=false")
    con.execute(r"create macro squash(s) as trim(regexp_replace(regexp_replace(upper(coalesce(s, '')), '[^A-Z0-9]+', ' ', 'g'), ' +', ' ', 'g'))")
    con.execute(f"create macro owner_key(s) as trim(regexp_replace(regexp_replace(' ' || squash(s) || ' ', '( ({SUFFIXES}))+ $', ' '), '^ (THE) ', ' '))")
    return con


def steps(con):
    """Runs one labelled statement at a time and prints how long it took."""
    def run(label, sql):
        t = time.time()
        con.execute(sql)
        print(f'{label}: {time.time() - t:.1f}s', flush=True)
    return run


def logit(p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def curve(z):
    return 1 / (1 + np.exp(-z))


def shift_to(z, level):
    """What to add to these log-odds so that the forecasts average `level`."""
    lo, hi = -3.0, 3.0
    for _ in range(60):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if curve(z + mid).mean() < level else (lo, mid)
    return (lo + hi) / 2
