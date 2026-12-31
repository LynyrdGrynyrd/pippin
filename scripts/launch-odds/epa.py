"""How often a new chemical filed with EPA was made: the one rate the accuracy page quotes.

    python epa.py --cache RAW/epa --out DATA/epa_rates.json

A premanufacture notice counts as made if EPA received its notice of commencement within five years, both as listed in the Federal
Register. Commencement is not a sale. The rate is of the notices filed from June 1994 to May 2021. The cache keeps the list of
documents and each notice, so a second run downloads nothing. The first takes about five minutes: the Register's search allows one request
every few seconds. From 2000 on a notice is cut from the day's XML file; before, it is read from the plain text.
"""
import argparse
import html
import json
import pathlib
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import pandas as pd

FIRST, LAST, HORIZON = pd.Timestamp('1994-06-01'), pd.Timestamp('2021-05-31'), pd.Timedelta(days=1826)
SEARCH = 'https://www.federalregister.gov/api/v1/documents.json?'
# One notice of 1999 carries the wrong agency, so one search runs without it.
TERMS = [('"premanufacture"', True), ('"notice of commencement"', True), ('"certain new chemicals"', True), ('"TSCA section 5"', True), ('"certain new chemicals"', False)]
WANTED = re.compile(r'new chemical(s| substances)?; ?(receipt|correction)|premanufacture notice', re.I)
DASH = str.maketrans({c: '-' for c in '–—‐‑‒−'})
# "P–05–12A", "P12-0215" and "P-8-0208". J is a microorganism, SN a new use, T a test, Y and L exemptions: only P is a premanufacture notice.
CASE = re.compile(r'^\W{0,3}([A-Z]{1,2})\s?-?\s?(\d{1,2})\s?-\s?(\d{1,4})\s?[A-Z]{0,2}\b')


def fetch(url):
    for wait in (20, 60, 180, 300, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'research-script'}), timeout=180) as r:
                return r.read().decode('utf-8', 'replace')
        except (urllib.error.URLError, TimeoutError) as e:
            if getattr(e, 'code', None) == 404:
                return None
            if not wait:
                raise
            time.sleep(wait)


def documents(cache):
    """The Register's documents that may hold these lists: number and day of publication."""
    path = cache / 'fr_docs.json'
    if not path.exists():
        rows = {}
        for term, by_agency in TERMS:
            for start in range(1994, 2027, 4):
                url = SEARCH + urllib.parse.urlencode([('per_page', '1000'), ('order', 'oldest'), *([('conditions[agencies][]', 'environmental-protection-agency')] if by_agency else []), ('conditions[term]', term),
                    ('conditions[publication_date][gte]', f'{start}-01-01'), ('conditions[publication_date][lte]', f'{start + 3}-12-31'), ('conditions[type][]', 'NOTICE'),
                    *[('fields[]', f) for f in ('title', 'publication_date', 'document_number')]])
                while url:
                    page = json.loads(fetch(url))
                    rows |= {r['document_number']: r for r in page.get('results', [])}
                    url = page.get('next_page_url')
                    time.sleep(4)
        path.write_text(json.dumps(list(rows.values())))
    return {r['document_number']: r['publication_date'] for r in json.loads(path.read_text()) if WANTED.search(r['title'])}


def download(cache, day, numbers):
    todo = [n for n in numbers if not (cache / 'xml' / f'{n}.xml').exists() and not (cache / 'txt' / f'{n}.txt').exists()]
    issue = fetch(f'https://www.govinfo.gov/bulkdata/FR/{day[:4]}/{day[5:7]}/FR-{day}.xml') if todo and day >= '2000' else None
    for n in todo:
        got = [x for x in re.findall(r'<NOTICE>.*?</NOTICE>', issue or '', re.S) if n in [d.translate(DASH) for d in re.findall(r'FR Doc\.?\s*([A-Z]?\d*[-–—][\d-]+)', x)]]
        if got:
            (cache / 'xml' / f'{n}.xml').write_text(''.join(got))
        elif text := fetch(f'https://www.govinfo.gov/content/pkg/FR-{day}/html/{n}.htm'):
            (cache / 'txt' / f'{n}.txt').write_text(text)


def clean(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()


def tables_xml(text):
    """(title and column heads, rows of cells) for each table."""
    for table in re.findall(r'<GPOTABLE.*?</GPOTABLE>', text, re.S):
        title = clean(' '.join(re.findall(r'<TTITLE>(.*?)</TTITLE>', table, re.S)))
        heads = [clean(h).lower() for h in re.findall(r'<CHED[^>]*>(.*?)</CHED>', table, re.S)]
        rows = [re.sub(r'<ENT([^>]*)/>', r'<ENT\1></ENT>', re.sub(r'<PRTPAGE[^>]*/>', '', r)) for r in re.findall(r'<ROW[^>]*>(.*?)</ROW>', table, re.S)]
        yield title, heads, [[clean(c) for c in re.findall(r'<ENT[^>]*>(.*?)</ENT>', r, re.S)] for r in rows]


def tables_text(text):
    """Fixed-width tables: a title, a rule, the heads, a rule, the rows, a rule. The case number and the dates are found by their pattern."""
    lines = [x for x in html.unescape(re.sub(r'<[^>]+>', '', text.replace('[[Page', '\n[[Page'))).split('\n') if not re.match(r'\s*\[\[Page', x)]
    rules = [i for i, x in enumerate(lines) if re.match(r'^\s*-{60,}\s*$', x)]
    for a, b, c in zip(rules, rules[1:], rules[2:] + [len(lines)]):
        heads = ' '.join(lines[a + 1:b]).lower()
        if 'case no' not in heads or b - a > 9:
            continue
        # One head is misspelt "Commenement".
        names = ['case', 'received', 'commence' if 'commen' in heads else 'end', 'chemical', *(['use'] if re.search(r'\buse\b', heads) else [])]
        rows = []
        for x in lines[b + 1:c]:
            if m := CASE.match(x):
                dates = re.findall(r'\d{1,2}/\d{1,3}/\d{2,4}', x)
                rows.append([m.group(0), *(dates + ['', ''])[:2], x[x.rfind(dates[-1]) + len(dates[-1]):] if dates else ''])
        yield ' '.join(x.strip() for x in lines[max(0, a - 3):a]), names, rows


def date(text, day):
    """The first date in the cell. A year after the notice's own is a misprint."""
    m = re.search(r'(\d{1,2})\s*[/-]\s*(\d{1,2})\s*[/-]\s*(\d{4}|\d{2})\b', text.translate(DASH))
    if not m:
        return pd.NaT
    month, d, y = map(int, m.groups())
    y += 0 if y > 99 else 2000 if y < 40 else 1900
    return pd.to_datetime(f'{y}-{month}-{d}', errors='coerce') if 1975 <= y <= int(day[:4]) + 1 else pd.NaT


def listings(cache, days):
    """Every line of a list of notices filed, and every line of a list of notices of commencement."""
    filed, begun = [], []
    for path in sorted([*(cache / 'xml').glob('*.xml'), *(cache / 'txt').glob('*.txt')], key=lambda f: (days[f.stem], f.stem)):
        day = days[path.stem]
        for title, heads, rows in (tables_xml if path.suffix == '.xml' else tables_text)(path.read_text()):
            find = lambda *words: next((i for i, h in enumerate(heads) if any(w in h for w in words)), None)
            commenced = find('commence', 'import date')
            if find('test') is not None and commenced is None:
                continue
            is_begun = commenced is not None or (re.search(r'commencement|NOCs?\b', title) and find('submitter', 'manufact', 'importer', 'company') is None)
            if not is_begun and find('use', 'submitter', 'manufact', 'importer', 'company') is None and path.suffix == '.xml':
                continue
            case, received, chemical = find('case'), find('receiv'), find('chemical', 'substance', 'identity')
            cell = lambda row, i: row[i] if i is not None and i < len(row) else ''
            for row in rows:
                m = CASE.match(cell(row, case).translate(DASH).strip().upper())
                if m and m.group(1) == 'P':
                    (begun if is_begun else filed).append({'case': f'{int(m.group(2)):02d}-{int(m.group(3)):04d}', 'received': date(cell(row, received), day), 'commenced': date(cell(row, commenced), day),
                        'chemical': re.sub(r'^\W*[gs]\)|[^a-z0-9]', '', cell(row, chemical).lower()), 'published': pd.Timestamp(day)})
    return pd.DataFrame(filed), pd.DataFrame(begun)


def notices(filed, begun):
    """One row per notice: the day it was filed, and the day its commencement was known, if ever."""
    year = filed.case.str[:2].astype(int)
    filed['fiscal'] = year + pd.Series(1900, index=year.index).where(year >= 50, 2000)
    # The filing day is the earliest received date on any listing, if it falls in the case number's fiscal year (October to September).
    start = pd.to_datetime((filed.fiscal - 1).astype(str) + '-10-01')
    filed['day'] = filed.received.where(filed.received.between(start - pd.Timedelta(days=15), start + pd.Timedelta(days=380)))
    d = filed.groupby('case').agg(fiscal=('fiscal', 'first'), day=('day', 'min'), chemical=('chemical', 'first')).reset_index().sort_values(['fiscal', 'case'])
    # Numbers are given out in order of receipt, so a missing date takes the day of the number before.
    d['day'] = d.groupby('fiscal').day.transform(lambda s: s.ffill().bfill())
    d = d.dropna(subset='day')
    n = begun.merge(d, on='case', suffixes=('', '_filed'))
    # EPA has 90 days to review. A commencement printed sooner is a misprinted number, unless it names the same chemical: then the filing was listed late.
    n = n[(n.published >= n.day + pd.Timedelta(days=60)) | (n.chemical == n.chemical_filed)]
    for k in ('received', 'commenced'):
        n[k] = n[k].where((n[k] >= n.day + pd.Timedelta(days=60)) & (n[k] <= n.published))
    known = n.groupby('case').agg(received=('received', 'min'), commenced=('commenced', 'min'), published=('published', 'first'))
    return d.set_index('case').day, known.received.fillna(known.commenced).fillna(known.published)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--cache', required=True)
    p.add_argument('--out', required=True)
    a = p.parse_args()
    cache = pathlib.Path(a.cache)
    for folder in ('xml', 'txt'):
        (cache / folder).mkdir(parents=True, exist_ok=True)
    days, by_day = documents(cache), {}
    for number, day in days.items():
        by_day.setdefault(day, []).append(number)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda x: download(cache, *x), by_day.items()))
    day, known = notices(*listings(cache, days))
    day = day[day.between(FIRST, LAST)]
    made = (known.reindex(day.index) - day) <= HORIZON
    with open(a.out, 'w') as f:
        json.dump({'rows': [{'table': 'All', 'n': len(day), 'rate': round(float(made.mean()), 4), 'years': f'{day.min():%Y-%m} to {day.max():%Y-%m}'}]}, f)
    print(len(day), round(float(made.mean()), 4))
