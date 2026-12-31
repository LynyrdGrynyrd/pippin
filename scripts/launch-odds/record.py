"""More filing-day facts about the owner's record, to sit beside the ones in features.py (same keys, one row per filing).

What is new here: dated proof of use (it comes months before the registration), records of the last 1, 3 and 5 years and with
a two-year half-life, allowed names still waiting and for how long, the record of the company's family (first word of its name
in the same city) and of its city, how the name relates to the owner's other names, and how common the name is. Every number
uses only what was on record strictly before the filing date, except the names filed on the same day. No divided child is
counted. The number of extensions is not used: the file keeps only its final value, so knowing it on the day would tell that no
more were asked for. facts.py runs this.
"""
from lib import OWNER, steps

DAY = "date_diff('day', date '1980-01-01', {})"
HALF_LIFE = 730.0
STOP = "('THE','AND','FOR','OF','BY','TO','IN','A','AN','YOUR','MY','WITH','ON','COM','INC','LLC','CO','YOU','ITS')"


def build(con, tm, milestones, start, end, out):
    run = steps(con)
    run('owners', f"""
        create temp table own as
        select serial_no, hash(arg_min(k, own_seq)) k, arg_min(word, own_seq) own_word,
               -- The family: subsidiaries and spellings that share the first word of the name and the city. A person is only themself.
               hash(arg_min(case when person then k else word || '|' || place end, own_seq)) fam, hash(arg_min(place, own_seq)) city
        from (
          select serial_no, own_seq, own_entity_cd = '01' person, split_part(owner_key(own_name), ' ', 1) word, {OWNER} k, squash(city) || '|' || coalesce(state, country, '') place
          from read_parquet('{tm}/owner.parquet') where length(owner_key(own_name)) > 0)
        group by serial_no""")
    # use_dt: the first proof of use on record. closed_dt: abandoned, or registered. lapsed_dt: allowed and closed without use, which an owner
    # abroad can do by registering on a registration at home.
    run('cases', f"""
        create temp table c as
        with x as (
          select cf.serial_no, cf.filing_dt d, cf.itu_only itu, cf.is_divided_child child, cf.use_file_in use_based, squash(cf.mark_id_char) txt,
                 o.k, o.fam, o.city, o.own_word, m.noa_dt, case when cf.itu_only then m.sou_dt when cf.use_file_in then m.registration_dt end use_dt, m.registration_dt, m.abandon_known_dt dead_dt,
                 coalesce(m.abandon_known_dt, m.registration_dt) closed_dt, m.first_ext_dt
          from read_parquet('{tm}/case.parquet') cf left join own o using (serial_no) left join read_parquet('{milestones}') m using (serial_no)
          where cf.filing_dt < date '{end}')
        select * exclude (k, fam, city), hash(replace(txt, ' ', '')) mark, length(txt) > 0 named,
               coalesce(k, hash(serial_no)) k, coalesce(fam, hash(serial_no)) fam, coalesce(city, hash(serial_no)) city,
               case when itu and noa_dt <= closed_dt and (use_dt is null or use_dt > closed_dt) then closed_dt end lapsed_dt
        from x""")
    con.execute('create temp view past as select * from c where not child')
    con.execute(f"create temp table t as select * from c where itu and d >= date '{start}'")

    def totals(name, key):
        """Running totals per key: the row with the last date before d is the record as it stood on d."""
        run(f'{name} totals', f"""
            create temp table {name}_t as
            with p as (select *, {key} key from past where {key} in (select {key} from t)),
            e as (
              select key, d dt, itu::int filed, (not itu)::int other, 0 allowed, 0 used, 0 lapsed, 0 left_open, 0 noa_sum, 0 ext, 0 wait from p
              union all select key, noa_dt, 0, 0, 1, 0, 0, 0, {DAY.format('noa_dt')}, 0, 0 from p where itu and noa_dt is not null
              union all select key, use_dt, 0, 0, 0, 1, 0, 0, 0, 0, 0 from p where itu and use_dt is not null
              union all select key, lapsed_dt, 0, 0, 0, 0, 1, 0, 0, 0, 0 from p where lapsed_dt is not null
              union all select key, first_ext_dt, 0, 0, 0, 0, 0, 0, 0, 1, 0 from p where itu and first_ext_dt is not null
              -- An allowed name stops waiting when it is used or closed.
              union all select key, greatest(noa_dt, coalesce(least(use_dt, closed_dt), use_dt, closed_dt)), 0, 0, 0, 0, 0, 1, -{DAY.format('noa_dt')}, 0,
                               case when use_dt is not null and (closed_dt is null or use_dt <= closed_dt) then greatest(0, date_diff('day', noa_dt, use_dt)) else 0 end
                        from p where itu and noa_dt is not null and coalesce(use_dt, closed_dt) is not null),
            s as (select key, dt, sum(filed) filed, sum(other) other, sum(allowed) allowed, sum(used) used, sum(lapsed) lapsed, sum(left_open) left_open,
                         sum(noa_sum) noa_sum, sum(ext) ext, sum(wait) wait from e group by key, dt)
            select key, dt, sum(filed) over w filed, sum(other) over w other, sum(allowed) over w allowed, sum(used) over w used, sum(lapsed) over w lapsed,
                   sum(allowed - left_open) over w waiting, sum(noa_sum) over w noa_sum, sum(ext) over w ext, sum(wait) over w wait,
                   -- Each event weighs half as much two years on; the scale is taken out again at the day asked.
                   sum(used * pow(2, {DAY.format('dt')} / {HALF_LIFE})) over w used_w, sum(lapsed * pow(2, {DAY.format('dt')} / {HALF_LIFE})) over w lapsed_w,
                   sum(filed * pow(2, {DAY.format('dt')} / {HALF_LIFE})) over w filed_w,
                   max(case when filed > 0 then dt end) over w last_filed, max(case when used > 0 then dt end) over w last_used, max(case when lapsed > 0 then dt end) over w last_lapsed
            from s window w as (partition by key order by dt)""")

    con.execute(f"create macro at_day(x, d) as coalesce(x, 0) * pow(2, -{DAY.format('d')} / {HALF_LIFE})")
    totals('own', 'k')
    run('owner', """
        create temp table f_own as
        with q as (select distinct k, d from t)
        select q.k, q.d, coalesce(a.allowed, 0) o_allowed, coalesce(a.used, 0) o_used, coalesce(a.lapsed, 0) o_lapsed, coalesce(a.waiting, 0) o_waiting,
               case when a.waiting > 0 then date_diff('day', date '1980-01-01', q.d) - a.noa_sum / a.waiting end o_wait_age,
               coalesce(a.ext, 0) o_ext, case when a.used > 0 then a.wait / a.used end o_use_lag,
               at_day(a.used_w, q.d) o_used_w, at_day(a.lapsed_w, q.d) o_lapsed_w, at_day(a.filed_w, q.d) o_filed_w,
               coalesce(a.used, 0) - coalesce(b.used, 0) o_used_1y, coalesce(a.lapsed, 0) - coalesce(b.lapsed, 0) o_lapsed_1y, coalesce(a.allowed, 0) - coalesce(b.allowed, 0) o_allowed_1y,
               coalesce(a.used, 0) - coalesce(b5.used, 0) o_used_5y, coalesce(a.lapsed, 0) - coalesce(b5.lapsed, 0) o_lapsed_5y, coalesce(a.filed, 0) - coalesce(b5.filed, 0) o_filed_5y,
               date_diff('day', a.last_filed, q.d) o_since_filed, date_diff('day', a.last_used, q.d) o_since_used, date_diff('day', a.last_lapsed, q.d) o_since_lapsed,
               -- Of the names allowed at least three years ago, the share used by now: the slow ones are in as often as the quick.
               coalesce(b3.allowed, 0) o_allowed_old, coalesce(b1.used, 0) o_used_old
        from q asof left join own_t a on q.k = a.key and a.dt < q.d
               asof left join own_t b on q.k = b.key and b.dt < q.d - interval 1 year
               asof left join own_t b1 on q.k = b1.key and b1.dt < q.d - interval 2 year
               asof left join own_t b3 on q.k = b3.key and b3.dt < q.d - interval 3 year
               asof left join own_t b5 on q.k = b5.key and b5.dt < q.d - interval 5 year""")
    totals('fam', 'fam')
    run('family', """
        create temp table f_fam as
        with q as (select distinct fam, d from t)
        select q.fam, q.d, coalesce(a.filed, 0) + coalesce(a.other, 0) fam_filed, coalesce(a.filed, 0) fam_itu, coalesce(a.used, 0) fam_used, coalesce(a.lapsed, 0) fam_lapsed, coalesce(a.waiting, 0) fam_waiting,
               at_day(a.used_w, q.d) fam_used_w, at_day(a.lapsed_w, q.d) fam_lapsed_w
        from q asof left join fam_t a on q.fam = a.key and a.dt < q.d""")
    totals('city', 'city')
    run('city', """
        create temp table f_city as
        with q as (select distinct city, d from t)
        select q.city, q.d, at_day(a.used_w, q.d) city_used_w, at_day(a.lapsed_w, q.d) city_lapsed_w, at_day(a.filed_w, q.d) city_filed_w
        from q asof left join city_t a on q.city = a.key and a.dt < q.d""")
    # Names the owner files together, and in the days before.
    run('same day', """
        create temp table f_day as
        with x as (select *, split_part(txt, ' ', 1) w1 from c where k in (select k from t)),
             n as (select k, d, count(distinct mark) filter (itu and not child) day_marks, count(distinct w1) filter (itu and not child) day_words, count(*) filter (use_based and not child) day_use,
                          count(distinct case when use_based and not child then mark end) day_use_marks from x group by k, d),
             u as (select k, d, mark, count(*) n from x where use_based and not child group by k, d, mark)
        select t.serial_no, greatest(1, n.day_marks) day_marks, greatest(1, n.day_words) day_words, n.day_use, coalesce(u.n, 0) day_same_mark_use
        from t join n using (k, d) left join u using (k, d, mark)""")
    run('days before', """
        create temp table f_near as
        select serial_no, count(*) filter (itu and not child) over (w range between interval 7 day preceding and interval 1 day preceding) itu_7d,
               count(*) filter (itu and not child) over (w range between interval 30 day preceding and interval 1 day preceding) itu_30d,
               count(*) filter (not itu and not child) over (w range between interval 180 day preceding and interval 1 day preceding) use_180d
        from c where k in (select k from t) window w as (partition by k order by d)""")
    # The same name before, spaces aside: in use, waiting, or given up, and how long ago.
    run('same name', """
        create temp table f_same as
        select t.serial_no, count(p.serial_no) sm_all, count(*) filter (not p.itu) sm_use, count(*) filter (p.use_dt < t.d) sm_used, count(*) filter (p.lapsed_dt < t.d and p.dead_dt is not null) sm_lapsed,
               count(*) filter (p.dead_dt < t.d) sm_dead, count(*) filter (p.itu and p.noa_dt < t.d and coalesce(p.use_dt, date '2100-01-01') >= t.d and coalesce(p.closed_dt, date '2100-01-01') >= t.d) sm_waiting,
               date_diff('day', max(p.d), t.d) sm_since, date_diff('day', min(p.d), t.d) sm_first, date_diff('day', max(case when p.dead_dt < t.d then p.dead_dt end), t.d) sm_since_dead,
               date_diff('day', min(case when p.itu and p.noa_dt < t.d and coalesce(p.use_dt, date '2100-01-01') >= t.d and coalesce(p.closed_dt, date '2100-01-01') >= t.d then p.noa_dt end), t.d) sm_wait_age
        from t left join past p on p.k = t.k and p.mark = t.mark and p.d < t.d and t.named
        group by t.serial_no, t.d""")
    # Any word of the name that the owner already sells under, not only the first; and the owner's own name in the mark.
    run('words', f"""
        create temp table wd as
        with p as (select serial_no, k, d, itu, use_dt, registration_dt, unnest(list_distinct(string_split(txt, ' '))) w from past where named and k in (select k from t)),
             e as (select k, w, d dt, 1 n, 0 r, 0 u from p union all select k, w, registration_dt, 0, 1, 0 from p where registration_dt is not null union all select k, w, use_dt, 0, 0, 1 from p where itu and use_dt is not null)
        select k, w, dt, sum(sum(n)) over x n, sum(sum(r)) over x r, sum(sum(u)) over x u from e where length(w) > 2 and w not in {STOP} group by k, w, dt window x as (partition by k, w order by dt)""")
    run('brand words', f"""
        create temp table f_word as
        with q as (select serial_no, k, d, unnest(list_distinct(string_split(txt, ' '))) w from t where named),
             a as (select q.serial_no, max(coalesce(wd.n, 0)) bw_filed, max(coalesce(wd.r, 0)) bw_reg, max(coalesce(wd.u, 0)) bw_used, count(*) filter (coalesce(wd.r, 0) > 0) bw_words
                   from (select * from q where length(w) > 2 and w not in {STOP}) q asof left join wd on q.k = wd.k and q.w = wd.w and wd.dt < q.d group by q.serial_no)
        select t.serial_no, coalesce(bw_filed, 0) bw_filed, coalesce(bw_reg, 0) bw_reg, coalesce(bw_used, 0) bw_used, coalesce(bw_words, 0) bw_words,
               length(t.own_word) > 2 and list_contains(string_split(t.txt, ' '), t.own_word) own_name_in_mark
        from t left join a using (serial_no)""")
    # How common the name and its first word are among everyone's filings.
    run('crowding', """
        create temp table f_crowd as
        with m as (select mark, dt, sum(sum(n)) over w n, sum(sum(r)) over w r from (
                     select mark, d dt, 1 n, 0 r from past where named union all select mark, registration_dt, 0, 1 from past where named and registration_dt is not null) group by mark, dt window w as (partition by mark order by dt)),
             f as (select hash(split_part(txt, ' ', 1)) w1, d dt, sum(count(*)) over (partition by hash(split_part(txt, ' ', 1)) order by d) n from past where named group by 1, 2),
             q as (select serial_no, mark, hash(split_part(txt, ' ', 1)) w1, d from t where named)
        select q.serial_no, coalesce(m.n, 0) name_filed, coalesce(m.r, 0) name_reg, coalesce(f.n, 0) word_common
        from q asof left join m on q.mark = m.mark and m.dt < q.d asof left join f on q.w1 = f.w1 and f.dt < q.d""")
    run('design', f"""
        create temp table f_design as
        select serial_no, count(*) dsg_codes, min(substr(design_search_cd, 1, 2)) dsg_first, bool_or(substr(design_search_cd, 1, 2) in ('02', '03')) dsg_figure, bool_or(substr(design_search_cd, 1, 2) = '27') dsg_letters
        from read_parquet('{tm}/design.parquet') where serial_no in (select serial_no from t) group by serial_no""")
    run('write', f"""
        copy (
          select t.serial_no, month(t.d) filed_month, o.* exclude (k, d), m.* exclude (fam, d), y.* exclude (city, d), a.* exclude (serial_no), n.* exclude (serial_no), s.* exclude (serial_no),
                 w.* exclude (serial_no), coalesce(r.name_filed, 0) name_filed, coalesce(r.name_reg, 0) name_reg, coalesce(r.word_common, 0) word_common,
                 coalesce(g.dsg_codes, 0) dsg_codes, g.dsg_first, coalesce(g.dsg_figure, false) dsg_figure, coalesce(g.dsg_letters, false) dsg_letters
          from t join f_own o on o.k = t.k and o.d = t.d join f_fam m on m.fam = t.fam and m.d = t.d join f_city y on y.city = t.city and y.d = t.d
          left join f_day a using (serial_no) left join f_near n using (serial_no) left join f_same s using (serial_no) left join f_word w using (serial_no)
          left join f_crowd r using (serial_no) left join f_design g using (serial_no)
          order by t.serial_no
        ) to '{out}' (format parquet, compression zstd)""")
