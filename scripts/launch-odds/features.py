"""Filing-day facts for each filing made before the product was on sale: the product type, and the owner's record the day before.

Every count about the owner's other filings uses only what was on record strictly before the filing date, except the names
filed on the same day, which are known by the end of it. A case divided from another after filing carries its parent's
filing date but did not exist that day, so it is in no count. facts.py runs this.
"""
from lib import OWNER, steps


def build(con, tm, milestones, start, end, out):
    run = steps(con)
    run('owners', f"""
        create temp table own as
        select serial_no, hash(arg_min(k, own_seq)) k, arg_min(entity, own_seq) entity, arg_min(country, own_seq) country, arg_min(state, own_seq) state, count(*) n_owners
        from (
          select serial_no, own_seq, {OWNER} k,
                 -- A blank country beside a US state is a later correction (98% of those launched), so it reads as US.
                 own_entity_cd entity, coalesce(country, case when state is not null then 'US' end) country, state
          from read_parquet('{tm}/owner.parquet') where length(owner_key(own_name)) > 0)
        group by serial_no""")
    run('cases', f"""
        create temp table c as
        select cf.serial_no, cf.filing_dt d, cf.itu_only itu, cf.is_divided_child child, cf.use_file_in use_based, hash(squash(cf.mark_id_char)) mark, hash(split_part(squash(cf.mark_id_char), ' ', 1)) word, length(squash(cf.mark_id_char)) > 0 named, coalesce(o.k, hash(cf.serial_no)) k,
               m.pub_dt, m.noa_dt, m.registration_dt, m.abandon_known_dt, m.cancel_dt,
               -- Sold: registered on a claim of use, or with proof of use on file by then. A planned name registered without it is settled, unsold.
               case when cf.use_file_in or (cf.itu_only and m.sou_dt <= m.registration_dt) then m.registration_dt end sold_dt,
               case when cf.itu_only then coalesce(m.abandon_known_dt, case when m.sou_dt <= m.registration_dt then null else m.registration_dt end) end unsold_dt
        from read_parquet('{tm}/case.parquet') cf
        left join own o using (serial_no)
        left join read_parquet('{milestones}') m using (serial_no)
        where cf.filing_dt < date '{end}'""")
    con.execute('create temp view past as select * from c where not child')
    # One row per owner and day with that day's changes, summed forward. An answer for day d reads the last row before d.
    # A revived case can be allowed after an abandonment on record: the day it was abandoned, it was not yet an allowed name left unused.
    run('owner days', """
        create temp table od as
        with e as (
          select k, d dt, 1 filed, itu::int itu_filed, use_based::int use_filed, 0 reg, 0 itu_used, 0 itu_dead, 0 itu_unused, 0 itu_cleared, 0 cancelled, 0 lag from past
          union all select k, registration_dt, 0,0,0, 1, (itu and sold_dt is not null)::int, 0,0,0,0, case when itu and sold_dt is not null then date_diff('day', d, sold_dt) else 0 end from past where registration_dt is not null
          union all select k, unsold_dt, 0,0,0,0,0, 1, coalesce(noa_dt <= unsold_dt, false)::int, 0,0,0 from past where unsold_dt is not null
          union all select k, pub_dt, 0,0,0,0,0,0,0, 1, 0,0 from past where itu and pub_dt is not null
          union all select k, cancel_dt, 0,0,0,0,0,0,0,0, 1,0 from past where cancel_dt is not null)
        select k, dt, sum(filed) filed, sum(itu_filed) itu_filed, sum(use_filed) use_filed, sum(reg) reg, sum(itu_used) itu_used,
               sum(itu_dead) itu_dead, sum(itu_unused) itu_unused, sum(itu_cleared) itu_cleared, sum(cancelled) cancelled, sum(lag) lag
        from e group by k, dt""")
    run('running totals', """
        create temp table ot as
        select k, dt, min(dt) over (partition by k) first_dt,
               sum(filed) over w filed, sum(itu_filed) over w itu_filed, sum(use_filed) over w use_filed, sum(reg) over w reg,
               sum(itu_used) over w itu_used, sum(itu_dead) over w itu_dead, sum(itu_unused) over w itu_unused,
               sum(itu_cleared) over w itu_cleared, sum(cancelled) over w cancelled, sum(lag) over w lag
        from od window w as (partition by k order by dt)""")
    run('targets', f"create temp table t as select * from c where itu and d >= date '{start}'")
    run('owner record', """
        create temp table f_owner as
        with q as (select distinct k, d from t)
        select q.k, q.d, a.first_dt, coalesce(a.filed,0) prior_filed, coalesce(a.itu_filed,0) prior_itu, coalesce(a.use_filed,0) prior_use,
               coalesce(a.reg,0) prior_reg, coalesce(a.itu_used,0) prior_itu_used, coalesce(a.itu_dead,0) prior_itu_dead,
               coalesce(a.itu_unused,0) prior_itu_unused, coalesce(a.itu_cleared,0) prior_itu_cleared, coalesce(a.cancelled,0) prior_cancelled,
               coalesce(a.lag,0) prior_lag,
               coalesce(a.filed,0) - coalesce(b.filed,0) filed_1y, coalesce(a.itu_filed,0) - coalesce(b.itu_filed,0) itu_1y,
               coalesce(a.itu_used,0) - coalesce(b3.itu_used,0) itu_used_3y, coalesce(a.itu_unused,0) - coalesce(b3.itu_unused,0) itu_unused_3y
        from q asof left join ot a on q.k = a.k and a.dt < q.d
               asof left join ot b on q.k = b.k and b.dt < q.d - interval 1 year
               asof left join ot b3 on q.k = b3.k and b3.dt < q.d - interval 3 year""")
    # The goods text is cut when use is proved (one registered case in five, one abandoned in a hundred), so nothing here
    # may depend on its length, on how many classes are left, or on two filings having the same wording.
    run('main class', f"""
        create temp table g as
        select serial_no, arg_min(primary_cd, class_seq) first_class
        from read_parquet('{tm}/class.parquet') group by serial_no""")
    # The owner's intent-to-use filings on the same day, and in the six months before.
    run('same-day names', """
        create temp table f_batch as
        select serial_no,
               greatest(1, count(*) filter (not child) over (partition by k, d)) same_day,
               greatest(1, count(*) filter (not child) over (partition by k, d, mark)) same_day_mark,
               count(*) filter (not child) over (partition by k order by d range between interval 180 day preceding and interval 1 day preceding) recent_itu
        from (select * from c where itu and k in (select k from t))""")
    # The same name, or its first word, in the owner's earlier filings: a line extension or a second try.
    run('same mark', """
        create temp table f_mark as
        select t.serial_no, count(p.serial_no) same_mark,
               count(*) filter (p.registration_dt < t.d) same_mark_reg,
               count(*) filter (p.itu and p.abandon_known_dt < t.d and p.registration_dt is null) same_mark_dead,
               count(*) filter (p.itu and p.noa_dt < t.d and (p.registration_dt is null or p.registration_dt >= t.d) and (p.abandon_known_dt is null or p.abandon_known_dt >= t.d)) same_mark_open
        from t left join past p on p.k = t.k and p.mark = t.mark and p.d < t.d and t.named
        group by t.serial_no""")
    run('first word', """
        create temp table f_word as
        with w as (select serial_no, k, d, word w, registration_dt from past where named and k in (select k from t)),
             s as (select k, w, dt, sum(n) over (partition by k, w order by dt) n, sum(r) over (partition by k, w order by dt) r
                   from (select k, w, dt, sum(n) n, sum(r) r from (select k, w, d dt, 1 n, 0 r from w union all select k, w, registration_dt, 0, 1 from w where registration_dt is not null) group by k, w, dt)),
             q as (select t.serial_no, t.k, t.d, t.word w from t where t.named)
        select q.serial_no, coalesce(s.n, 0) word_filed, coalesce(s.r, 0) word_reg
        from q asof left join s on q.k = s.k and q.w = s.w and s.dt < q.d""")
    # What the owner sold, and what it closed unsold, in the same class.
    run('owner in class', """
        create temp table f_class as
        with x as (select c.serial_no, c.k, c.d, g.first_class cl, c.child, c.sold_dt, c.unsold_dt, c.noa_dt from c join g using (serial_no) where c.k in (select k from t)),
             e as (select k, cl, d dt, 1 n, 0 r, 0 u from x where not child union all select k, cl, sold_dt, 0, 1, 0 from x where not child and sold_dt is not null
                   union all select k, cl, unsold_dt, 0, 0, 1 from x where not child and noa_dt <= unsold_dt),
             s as (select k, cl, dt, sum(n) over w n, sum(r) over w r, sum(u) over w u from (select k, cl, dt, sum(n) n, sum(r) r, sum(u) u from e group by k, cl, dt) window w as (partition by k, cl order by dt))
        select x.serial_no, coalesce(s.n,0) class_filed, coalesce(s.r,0) class_used, coalesce(s.u,0) class_unused
        from (select x.* from x join t using (serial_no)) x asof left join s on x.k = s.k and x.cl = s.cl and s.dt < x.d""")
    run('write', f"""
        copy (
          select t.serial_no, t.d filing_dt, t.k owner_key, own.entity, own.country, own.state, own.n_owners,
                 -- Plain letters were drawing code 1 until November 2003 and 4 since; some old launched names were given a 4 later.
                 replace(cf.mark_draw_cd, '1', '4') mark_draw_cd, cf.draw_color_file_in color,
                 cf.certification_in or cf.collective_in or cf.coll_serv_mark_in or cf.coll_trade_mark_in collective, cf.is_divided_child,
                 length(squash(cf.mark_id_char)) mark_len, length(squash(cf.mark_id_char)) - length(replace(squash(cf.mark_id_char), ' ', '')) + t.named::int mark_words,
                 regexp_matches(coalesce(cf.mark_id_char, ''), '[0-9]') mark_digit,
                 g.first_class primary_class,
                 date_diff('day', o.first_dt, t.d) owner_age, o.* exclude (k, d, first_dt),
                 b.* exclude (serial_no), m.* exclude (serial_no), coalesce(w.word_filed,0) word_filed, coalesce(w.word_reg,0) word_reg, x.* exclude (serial_no)
          from t left join own using (serial_no) join read_parquet('{tm}/case.parquet') cf using (serial_no)
          left join g using (serial_no) join f_owner o on o.k = t.k and o.d = t.d
          left join f_batch b using (serial_no) left join f_mark m using (serial_no) left join f_word w using (serial_no) left join f_class x using (serial_no)
          order by t.serial_no
        ) to '{out}' (format parquet, compression zstd)""")
