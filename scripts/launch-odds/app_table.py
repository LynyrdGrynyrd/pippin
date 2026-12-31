"""Write what the app loads: launch-odds-table.json (questions, points, counts) and launch-odds-words.json (what a description's words add).

    python app_table.py --launch launch.json --launch-words words.json --survival survival.json --survival-words words.json \
        --features features.parquet --labels labels.parquet --version 2027-01 --out ../../modules/financials/model
"""
import argparse
import json
import pathlib

import duckdb

TYPES = ['Chemicals for industry', 'Paints and coatings', 'Cosmetics and cleaning products', 'Lubricants and fuels', 'Pharmaceuticals and supplements', 'Metal goods', 'Machines', 'Hand tools', 'Electronics, software and instruments', 'Medical devices', 'Lighting, heating and cooking appliances', 'Vehicles', 'Firearms and fireworks', 'Jewelry and watches', 'Musical instruments', 'Paper goods and printed matter', 'Rubber and plastic materials', 'Leather goods and bags', 'Building materials', 'Furniture', 'Housewares and glass', 'Ropes, tents and sacks', 'Yarns and threads', 'Fabrics and bedding', 'Clothing and shoes', 'Lace, buttons and trims', 'Carpets and wall coverings', 'Toys, games and sporting goods', 'Meat, dairy and prepared foods', 'Coffee, flour, bakery and snacks', 'Fresh produce, seeds and pet food', 'Beer, juice and soft drinks', 'Wine and spirits', 'Tobacco and vaping', 'Advertising and retail services', 'Finance, insurance and real estate', 'Construction and repair', 'Telecommunications', 'Transport and storage', 'Material treatment and manufacturing', 'Education and entertainment', 'Software services and research', 'Restaurants and hotels', 'Medical, beauty and farm services', 'Legal, security and personal services']
QUARTERS = [('0-24', 'Under 25%'), ('25-49', '25 to 49%'), ('50-74', '50 to 74%')]

# id in the app, label, the question in the launch card (survival card names in SURVIVAL below), answers in the card's order.
NAME = [
    ('productType', 'Product type', 'product', [(str(i + 1), t) for i, t in enumerate(TYPES)]),
    ('nameWords', 'Words in the name', 'words', [('1', 'One'), ('2', 'Two'), ('3', 'Three'), ('4', 'Four'), ('5+', 'Five or more')]),
    ('drawing', 'Filed as', 'logo', [('letters', 'Plain letters'), ('logo', 'A logo or styled letters')]),
    ('buildsOn', 'Builds on', 'brand', [('nothing', 'Nothing, it is new'), ('company', 'The company’s own name'), ('registered', 'A name it has registered')]),
    ('sameDay', 'Planned names filed that day', 'same_day', [('1', '1, this one'), ('2', '2'), ('3-4', '3 or 4'), ('5-9', '5 to 9'), ('10+', '10 or more')]),
    ('filedName', 'This name before', 'before', [('never', 'Never filed'), ('planned', 'Filed for a planned product'), ('sold', 'Filed for a product on sale'), ('lapsed', 'Filed, then given up unused')]),
]
COMPANY = [
    ('company', 'Owner', 'company', [('company', 'Corporation or other company'), ('llc', 'LLC'), ('person', 'One person')]),
    ('place', 'Where the owner is', 'place', [('ca-nv', 'California or Nevada'), ('ny-nj-pa', 'New York, New Jersey or Pennsylvania'), ('fl', 'Florida'), ('midwest', 'The Midwest'), ('us', 'Elsewhere in the US'), ('east-asia', 'East Asia'), ('europe', 'Europe'), ('abroad', 'Another country')]),
    ('filedBefore', 'Trademarks filed before', 'history', [('0', 'None'), ('1-4', '1 to 4'), ('5-19', '5 to 19'), ('20-99', '20 to 99'), ('100-499', '100 to 499'), ('500+', '500 or more')]),
    ('launchRecord', 'Share of its planned names launched', 'record', [('none', 'None decided yet'), *QUARTERS, ('75+', '75% or more')]),
    ('onSale', 'Share of its filings for names in use', 'in_use', [('none', 'No filings yet'), ('0-9', 'Under 10%'), ('10-33', '10 to 33%'), ('34-66', '34 to 66%'), ('67+', '67% or more')]),
    ('renewed', 'Share of its registrations renewed', 'kept', [('none', 'None that old'), *QUARTERS, ('75-99', '75 to 99%'), ('100', 'All')]),
]
# Without an earlier filing these have one possible answer, the first. A planner who does not know gets the points of the average filer with a record.
SKIPPED = {'filedName', 'launchRecord', 'onSale', 'renewed'}


def points_of(card, question, skip):
    q = card['questions'].get(question)
    if q is None:
        return None
    return [a['points'] for a in q['answers']][skip:], [a['names'] for a in q['answers']][skip:]


def outcome(card, average, filed):
    points, pairs = {}, []
    ids = {key: id_ for id_, _, key, _ in NAME + COMPANY}
    unknown = {}
    for id_, _, key, answers in NAME + COMPANY:
        got = points_of(card, key, 1 if key == 'product' else 0)
        if got is None:
            points[id_] = [0] * (len(answers) + (id_ in SKIPPED))
            continue
        p, n = got
        assert len(p) == len(answers), (id_, len(p), len(answers))
        if id_ in SKIPPED:
            unknown[key] = round(sum(a * b for a, b in zip(p[1:], n[1:])) / sum(n[1:]), 3)
            p = p + [unknown[key]]
        points[id_] = p
    for t in card.get('pairs', []):
        a, b = t['questions']
        assert 'product' not in (a, b) and ids[a] not in SKIPPED
        pairs.append({'questions': [ids[a], ids[b]], 'points': [row + ([0] if ids[b] in SKIPPED else []) for row in t['points']]})
    return {'base': card['base'], 'average': average, 'names': card['names'], 'filed': filed, 'points': points, **({'pairs': pairs} if pairs else {})}


def main(a):
    read = lambda path: json.load(open(path))
    launch, survival = read(a.launch), read(a.survival)
    questions = []
    for about, rows in (('company', COMPANY), ('name', NAME)):
        for id_, label, _, answers in rows:
            q = {'id': id_, 'label': label, 'about': about, 'answers': [{'id': i, 'label': t} for i, t in answers]}
            if id_ in SKIPPED:
                q['answers'].append({'id': 'unknown', 'label': 'Don’t know'})
                q['skippedBy'] = {'question': 'filedBefore', 'answer': '0'}
            questions.append(q)
    con = duckdb.connect()
    # Names filed long enough before the day the odds were learned for a slow launch to be in, and what was known of them that day.
    o = f"date '{launch['origin']}'"
    before = ['0', '1-4', '5-19', '20-99', '100-499', '500+']
    counted = con.execute(f"""
        select x.primary_class::int, (x.prior_filed >= 1)::int + (x.prior_filed >= 5)::int + (x.prior_filed >= 20)::int + (x.prior_filed >= 100)::int + (x.prior_filed >= 500)::int h,
               count(*), count(*) filter (l.launched and l.outcome_known_dt < {o})
        from read_parquet('{a.features}') x join read_parquet('{a.labels}') l using (serial_no)
        where l.cleared and not x.is_divided_child and x.filing_dt >= {o} - interval 138 month and x.filing_dt < {o} - interval 66 month and try_cast(x.primary_class as int) between 1 and 45
        group by all order by all""").fetchall()
    table = {
        'version': a.version, 'questions': questions,
        'launch': outcome(launch, launch['level'], launch['filed']), 'survival': outcome(survival, survival['level'], survival['filed']),
        'counted': [[str(c), before[h], n, k] for c, h, n, k in counted],
    }
    lw, sw = read(a.launch_words), read(a.survival_words)
    # null: not learned for that outcome, which is not the same as 0, since the term divides by the root of how many words count.
    words = {w: [lw['words'].get(w), sw['words'].get(w)] for w in sorted(lw['words'].keys() | sw['words'].keys())}
    # One everyday word stands for one word in both lists; where a list has the everyday word itself, that comes first.
    assert all(sw['same'][k] == v for k, v in lw['same'].items() if k in sw['same'])
    same = dict(sorted((sw['same'] | lw['same']).items()))
    for name, value in (('table', table), ('words', {'same': same, 'words': words})):
        path = pathlib.Path(a.out) / f'launch-odds-{name}.json'
        path.write_text(json.dumps(value, separators=(',', ':'), ensure_ascii=False))
        print(path.name, path.stat().st_size)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    for name in ['launch', 'launch-words', 'survival', 'survival-words', 'features', 'labels', 'version', 'out']:
        p.add_argument(f'--{name}', required=True)
    main(p.parse_args())
