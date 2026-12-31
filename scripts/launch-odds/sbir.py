"""How often a Phase I research award (SBIR or STTR) led to a Phase II from the same agency: the one rate the accuracy page quotes.

    curl -fsSL -o RAW/awards.csv https://data.www.sbir.gov/mod_awarddatapublic_no_abstract/award_data_no_abstract.csv
    python sbir.py --awards RAW/awards.csv --out DATA/sbir_rates.json

A Phase II is a funding decision, not a sale. Each one is linked to at most one Phase I of the same firm and agency, from the same year or
up to three years before, by the first of these that holds (the closer title, then the later Phase I, wins a tie): the same tracking
number or grant serial (NIH's R43DK115254 and 2R44DK115254-02 share DK115254), the same title, or titles that share 60% of their words.
The rate is of the Phase I awards of 2012 to 2021.
"""
import argparse
import json
import re
from collections import defaultdict

import pandas as pd

YEARS = (2012, 2021)
STOP = set('a an and for of the in on to with by using based via from novel new development advanced system systems'.split())
LEGAL = r'\b(INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LLC|LTD|LIMITED|LP|PLLC|PC|THE)\b'


def firms(d):
    """One id per firm: rows that share a name (legal words off), a UEI or a DUNS number."""
    name = d.Company.str.upper().str.replace(r'[^A-Z0-9 ]', ' ', regex=True).str.replace(LEGAL, ' ', regex=True).str.replace(r'\s+', '', regex=True)
    parent = {}

    def find(x):
        while parent.setdefault(x, x) != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for n, uei, duns in zip(name, d.UEI, d.Duns):
        a = find('n' + n)
        for tag, v in (('u', uei), ('k', duns)):
            if len(v) >= 9 and len(set(v)) > 2:
                b = find(tag + v)
                if a != b:
                    parent[b] = a
    return pd.factorize(pd.Series('n' + name).map(find))[0]


def title(s):
    s = re.sub(r'\b(SBIR|STTR|USDA|NSF)\b|\bPHASE\s+(I{1,3}|1|2|IIB)\b|\(PHASE.*?\)', ' ', s.upper())
    return re.sub(r'\s+', ' ', re.sub(r'[^A-Z0-9]+', ' ', s)).strip()


def serials(tracking, contract, agency):
    out = set()
    if len(t := tracking.strip().upper().lstrip('0')) >= 4:
        out.add('t' + t)
    for v in (tracking.upper(), contract.upper()):
        m = re.search(r'([A-Z]{2}\d{6})', v) if 'Health' in agency else re.search(r'(SC\d{7}|\d\dER\d{5}|AR\d{7})', v) if 'Energy' in agency else None
        if m:
            out.add('s' + m.group(1))
        if 'Health' in agency and (m := re.match(r'^([A-Z]{2})(\d{5})-', v)):  # NIH before 1999: CA62808-01A4
            out.add(f's{m.group(1)}0{m.group(2)}')
    if len(c := re.sub(r'[^A-Z0-9]', '', contract.upper())) >= 9:
        out.add('c' + c)
    return out


def linked(p1, p2):
    """The rows of p1 that a Phase II followed."""
    said = lambda t: frozenset(w for w in t.lower().split() if w not in STOP and len(w) > 1)
    ones = [(r.year, r.date, r.title, r.serials, said(r.title)) for r in p1.itertuples()]
    by = defaultdict(list)
    for i, k in enumerate(zip(p1.firm, p1.Agency)):
        by[k].append(i)
    out = set()
    for r in p2.itertuples():
        near = {}
        for i in by[r.firm, r.Agency]:
            year, date, _, _, words = ones[i]
            if 0 <= r.year - year <= 3 and not date > r.date:
                both = said(r.title)
                near[i] = len(both & words) / max(len(both | words), 1)
        for hit in ([i for i in near if r.serials & ones[i][3]], [i for i in near if r.title and r.title == ones[i][2]], [i for i in near if near[i] >= 0.6]):
            if hit:
                out.add(max(hit, key=lambda i: (near[i], ones[i][0])))
                break
    return out


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--awards', required=True)
    p.add_argument('--out', required=True)
    a = p.parse_args()
    d = pd.read_csv(a.awards, dtype=str, encoding='utf-8-sig').fillna('')
    d = d.assign(firm=firms(d), year=d['Award Year'].astype(int), date=pd.to_datetime(d['Proposal Award Date'], errors='coerce'), title=d['Award Title'].map(title))
    # The file repeats some awards.
    one, two = (d[d.Phase == phase].drop_duplicates(['firm', 'Agency', 'title', 'Agency Tracking Number', 'year']).reset_index(drop=True) for phase in ('Phase I', 'Phase II'))
    for x in (one, two):
        x['serials'] = [serials(*v) for v in zip(x['Agency Tracking Number'], x.Contract, x.Agency)]
    won = one.index.isin(list(linked(one, two)))[one.year.between(*YEARS)]
    with open(a.out, 'w') as f:
        json.dump({'rows': [{'table': 'All', 'n': len(won), 'rate': round(float(won.mean()), 4), 'years': f'{YEARS[0]} to {YEARS[1]}'}]}, f)
    print(len(won), round(float(won.mean()), 4))
