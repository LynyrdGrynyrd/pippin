"""Make the tables the models read from the US Patent and Trademark Office's case files, as Parquet from Hugging Face.

    python extract.py --raw RAW --out DATA/tm --locked LOCKED [--memory 9GB --threads 4]

RAW holds the files run.sh downloads (illeatmyhat/uspto-trademarks, the latest state of each case, data to 2026-11-30).
--out gets what modellers may read, --locked what they may not:

- Launch: nothing of what became of filings made from 2018 on is in --out. Survival: no cancellation of a filing made from 2013 on is.
- LOCKED/truth.parquet holds every outcome, and LOCKED/milestones.parquet the dates of every case, for the facts of the locked filings.

Being listed in test_index.parquet means the name was allowed (and registered, for survival_test), and nothing more. Scoring leaves out of
survival_test what was registered without proof of use.

Definitions. Planned (`itu_only`): filed on intent to use and no other basis. Allowed (`cleared`): the office sent a notice of allowance.
Launched: registered, with proof of use on file. An owner abroad can register on a registration at home and never show use (about one in
twelve do): that name is not launched, known the day it was registered. Resolved: registered, or dead before that. Survived, asked only of
launched names: not cancelled within 90 months of registration. A divided child was split off another case after filing but carries its
filing date, so no model counts it.
"""
import argparse
import os

from lib import connect, steps

LAUNCH_LOCK, SURVIVAL_LOCK = "date '2018-01-01'", "date '2013-01-01'"
DATA_END = "date '2026-12-02'"
LAST_JUDGED = "date '2019-05-31'"  # a name registered by then was 90 months old when the data ended
EVENTS = {
    'pub': "'PUBO'", 'allowed': "'NOAM'", 'used': "'IUAF','IUSF','EISU','EAAU','LSOU'",
    'extended': "'EXT1','EXT2','EXT3','EXT4','EXT5','EEXT','LEXT'",
    'abandoned': "'ABN0','ABN1','ABN2','ABN3','ABN4','ABN5','ABN6','ABN7','ABN8','ABN9'",
    'cancelled': "'C8..','C8.T','CAEX','C7..','C18.','C24.','C37.','EXRG','C71T','C6AF','C6BF','IIRN'",
}
# Dead registrations by status. A few have no cancellation date of their own, and then the last such event dates it.
DEAD_REGISTRATION = "'626','709','710','711','712','713','714','781','782','783','900'"
NAME_END = '( (INC|INCORPORATED|LLC|LC|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|LP|LLP|PLC|GMBH|AG|SA|SAS|SRL|SPA|BV|NV|AB|KK|KG|PTY|PTE|PC|LLLP|THE))+$'


def extract(con, raw, out, locked):
    run = steps(con)

    def write(name, select, folder=out):
        run(f'write {name}', f"copy ({select}) to '{folder}/{name}.parquet' (format parquet, compression zstd)")

    def first(group, at='min'):
        return f'{at}(event_dt) filter (event_cd in ({EVENTS[group]}) and in_range)'

    run('cases', f"""create temp table cf as select *,
          use_intent_file_in and not coalesce(use_file_in, false) and not coalesce(for_app_file_in, false) and not coalesce(for_reg_file_in, false) and not coalesce(intl_reg_file_in, false) itu_only,
          (substr(serial_no, 1, 2) in ('75','76','77','78','79','85','86','87','88','90','97') and substr(serial_no, 3, 3) >= '975') or (substr(serial_no, 1, 2) = '74' and serial_no >= '74800000') child
        from (select serial_no, filing_dt, mark_id_char, mark_draw_cd, std_char_claimed_in, attorney_name, draw_color_file_in, use_file_in, use_intent_file_in, for_app_file_in, for_reg_file_in, intl_reg_file_in,
                     certification_in, collective_in, coll_serv_mark_in, coll_trade_mark_in, publication_dt, registration_dt, abandon_dt, cancel_dt, status_cd, status_dt
              from read_parquet('{raw}/case_file/data_0.parquet') where filing_dt between '1980-01-01' and '2021-12-31')""")
    # An event dated before the filing or after the data ended is a slip. A notice of allowance counts all the same: it was sent.
    run('events', f"""create temp table ev as select serial_no, {first('pub')} pub_ev, coalesce({first('allowed')}, min(event_dt) filter (event_cd = 'NOAM')) noa_dt, {first('used')} sou_dt, {first('extended')} first_ext_dt,
          {first('abandoned', 'max')} abn_last, {first('cancelled', 'max')} can_last
        from (select serial_no, event_cd, event_dt, coalesce(event_dt >= filing_dt and event_dt <= {DATA_END}, false) in_range
              from read_parquet('{raw}/event/data_[012].parquet') join (select serial_no, filing_dt from cf) using (serial_no) where event_cd in ({','.join(EVENTS.values())}))
        group by serial_no""")
    run('outcomes', f"""create temp table d as
        with a as (select cf.*, ev.* exclude (serial_no), status_cd between '600' and '614' or status_cd in ('618','632','901') dead,
                     coalesce(cancel_dt, case when status_cd in ({DEAD_REGISTRATION}) then can_last end) cancelled_dt
                   from cf left join ev using (serial_no))
        select *, noa_dt is not null cleared, registration_dt is not null registered, registration_dt is not null and sou_dt is not null launched, registration_dt is not null or dead resolved,
          -- An abandonment is known once it is on record, which can be weeks after the day it counts from.
          case when registration_dt is not null then registration_dt when dead then greatest(filing_dt, coalesce(greatest(abandon_dt, abn_last), abandon_dt, abn_last, status_dt)) end known_dt,
          case when sou_dt is not null and registration_dt <= {LAST_JUDGED} then coalesce(cancelled_dt > registration_dt + interval 90 month, true) end survived_7_5,
          case when sou_dt is not null then (registration_dt + interval 90 month)::date end survival_known_dt
        from a""")
    # The lawyer and the standard-character flag can be filled in after launch: only first_trial.py --with-flags reads them, to show it.
    write('case', """select serial_no, filing_dt, mark_id_char, mark_draw_cd, std_char_claimed_in, attorney_name, use_file_in, draw_color_file_in, certification_in, collective_in, coll_serv_mark_in, coll_trade_mark_in,
        itu_only, child is_divided_child from d order by serial_no""")

    def dates(cancel):
        return f"""select serial_no, filing_dt, least(publication_dt, pub_ev) pub_dt, noa_dt, sou_dt, first_ext_dt, registration_dt,
            case when registration_dt is null then known_dt end abandon_known_dt, {cancel} cancel_dt from d"""

    def outcomes(survived, survival_known):
        return f"""select serial_no, filing_dt, cleared, noa_dt cleared_dt, registered, launched, registration_dt, known_dt outcome_known_dt, resolved, {survived} survived_7_5, {survival_known} survival_known_dt,
            child is_divided_child from d where itu_only and filing_dt >= '1989-11-01'"""

    open_only = f'case when filing_dt < {SURVIVAL_LOCK} then {{}} end'.format
    write('milestones', f"{dates(open_only('cancelled_dt'))} where filing_dt < {LAUNCH_LOCK} order by serial_no")
    write('milestones', f"{dates('cancelled_dt')} order by serial_no", locked)
    write('labels', f"{outcomes(open_only('survived_7_5'), open_only('survival_known_dt'))} and filing_dt < {LAUNCH_LOCK} order by serial_no")
    write('truth', f"{outcomes('survived_7_5', 'survival_known_dt')} order by serial_no", locked)
    write('test_index', f"""select * from (
          select serial_no, filing_dt, case when year(filing_dt) in (2018, 2019) then 'test_a' when year(filing_dt) in (2020, 2021) then 'test_b' when year(filing_dt) in (2013, 2014) and registration_dt <= {LAST_JUDGED} then 'survival_test' end "set"
          from d where itu_only and cleared) where "set" is not null order by serial_no""")
    # Once a name is registered the office marks later changes in the goods text: [deleted], ((deleted)) and *added*. Put back as filed,
    # or the marks would tell which names were launched.
    write('goods', rf"""with t as (select distinct serial_no, statement_seq, substr(statement_type_cd, 3, 3) class_code,
              trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(statement_text, '\*[^*]*\*', ' ', 'g'), '\[|\]|\(\(|\)\)|\*', ' ', 'g'), '\s+', ' ', 'g'), '\s+([,;.:])', '\1', 'g')) x
            from read_parquet('{raw}/statement/data_[0123].parquet') semi join cf using (serial_no) where statement_type_cd like 'GS%')
        select serial_no, class_code, trim(regexp_replace(regexp_replace(regexp_replace(x, '([,;])(\s*[,;.])+', '\1', 'g'), '^[\s,;.]+', ''), '[\s,;.]+$', '')) as text from t order by serial_no, statement_seq""")
    # Type 10 is the applicant as filed. A case with none keeps its lowest type.
    run('owners', f"""create temp table ow as
        with o as (select distinct serial_no, own_seq, own_type_cd, own_name, own_entity_cd, own_addr_city city, own_addr_state_cd state, own_addr_country_cd country
                   from read_parquet('{raw}/owner/data_[01].parquet') semi join cf using (serial_no)),
             b as (select serial_no, case when bool_or(own_type_cd = '10') then '10' else min(own_type_cd) end own_type_cd from o group by serial_no)
        select o.* from o join b using (serial_no, own_type_cd)""")
    write('owner', 'select serial_no, own_seq, own_name, own_entity_cd, city, state, country from ow order by serial_no, own_seq')
    run('classes', f"create temp table cl as select serial_no, class_seq, min(primary_cd) primary_cd from read_parquet('{raw}/classification/data_0.parquet') semi join cf using (serial_no) group by serial_no, class_seq")
    write('class', 'select * from cl order by serial_no, class_seq')
    write('design', f"select distinct serial_no, design_search_cd from read_parquet('{raw}/design_search/data_0.parquet') semi join cf using (serial_no) order by all")
    # What score.py groups by: product type, filing year and how many filings the owner made before.
    run('owner names', f"""create temp table onm as select serial_no, filing_dt,
          nullif(trim(regexp_replace(regexp_replace(trim(regexp_replace(regexp_replace(upper(strip_accents(own_name)), '[.''’]', '', 'g'), '[^A-Z0-9]+', ' ', 'g')), '{NAME_END}', '', 'g'), '^THE ', '')), '') nm
        from cf left join (select serial_no, min_by(own_name, own_seq) own_name from ow group by serial_no) using (serial_no)""")
    write('strata', """select serial_no, nm owner_norm, case when nm is null or prior = 0 then '0' when prior < 5 then '1-4' when prior < 20 then '5-19' when prior < 100 then '20-99' else '100+' end size_band,
          primary_cd primary_class, year(filing_dt)::int filing_year, child is_divided_child
        from (select serial_no, nm, filing_dt, rank() over (partition by nm order by filing_dt) - 1 prior from onm) join (select serial_no, itu_only, child from cf) using (serial_no)
          left join (select serial_no, min_by(primary_cd, class_seq) primary_cd from cl group by serial_no) using (serial_no)
        where itu_only order by serial_no""")


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    for name in ['raw', 'out', 'locked']:
        p.add_argument(f'--{name}', required=True)
    p.add_argument('--memory', default='9GB')
    p.add_argument('--threads', type=int, default=4)
    a = p.parse_args()
    tmp = f'{a.locked}/tmp'
    for folder in (a.out, a.locked, tmp):
        os.makedirs(folder, exist_ok=True)
    with connect(tmp, a.memory, a.threads) as con:
        con.execute('set preserve_insertion_order=true')
        extract(con, a.raw, a.out, a.locked)
