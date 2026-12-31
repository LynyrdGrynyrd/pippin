"""The owner's record of keeping registrations, as it stood the day before each filing.

A registration is asked for proof of use in its sixth year (plus six months of grace), and nearly every lapse is recorded
79 to 83 months after registration (up to 89 for those of 1993-95 and some of 2005). So a registration counts here once it is
84 months old: kept, or lost if a cancellation dated before the filing day (and within 90 months of registration) is on
record. Any filing basis counts. facts.py runs this.
"""
from lib import OWNER, steps


def build(con, tm, milestones, start, end, out):
    run = steps(con)
    run('filings', f"""create temp table t as select serial_no, filing_dt d from read_parquet('{tm}/case.parquet')
        where itu_only and filing_dt >= date '{start}' and filing_dt < date '{end}'""")
    # Registrations old enough to be decided by the last filing day.
    run('registrations', f"""create temp table r as
        select m.serial_no, m.registration_dt reg, m.cancel_dt, c.itu_only itu
        from read_parquet('{milestones}') m join read_parquet('{tm}/case.parquet') c using (serial_no)
        where m.registration_dt < date '{end}' - interval 84 month and not c.is_divided_child""")
    run('owners', f"""create temp table own as
        select serial_no, hash(arg_min({OWNER}, own_seq)) k from read_parquet('{tm}/owner.parquet')
        semi join (select serial_no from t union select serial_no from r) using (serial_no) where length(owner_key(own_name)) > 0 group by serial_no""")
    run('classes', f"""create temp table cl as
        select serial_no, arg_min(primary_cd, class_seq) cl from read_parquet('{tm}/class.parquet')
        semi join (select serial_no from t union select serial_no from r) using (serial_no) group by serial_no""")
    run('kept and lost', """create temp table e as
        with x as (select own.k, cl.cl, r.itu, r.reg + interval 84 month dt, r.cancel_dt < r.reg + interval 90 month lost, greatest(r.cancel_dt, r.reg + interval 84 month) lost_dt
                   from r join own using (serial_no) left join cl using (serial_no) semi join (select k from t join own using (serial_no)) q on q.k = own.k)
        select k, cl, dt::date dt, 1 n, 0 l, itu::int ni, 0 li from x
        union all select k, cl, lost_dt::date, 0, 1, 0, itu::int from x where lost""")
    run('running totals', """create temp table s as select k, dt, sum(n) over w n, sum(l) over w l, sum(ni) over w ni, sum(li) over w li
        from (select k, dt, sum(n) n, sum(l) l, sum(ni) ni, sum(li) li from e group by k, dt) window w as (partition by k order by dt)""")
    run('totals by class', """create temp table sc as select k, cl, dt, sum(n) over w n, sum(l) over w l
        from (select k, cl, dt, sum(n) n, sum(l) l from e group by k, cl, dt) window w as (partition by k, cl order by dt)""")
    run('write', f"""copy (
        with q as (select t.serial_no, t.d, own.k, cl.cl from t left join own using (serial_no) left join cl using (serial_no)),
             a as (select q.*, s.n, s.l, s.ni, s.li from q asof left join s on q.k = s.k and s.dt < q.d),
             b as (select a.*, r5.n n5, r5.l l5 from a asof left join s r5 on a.k = r5.k and r5.dt < a.d - interval 5 year)
        select b.serial_no, coalesce(b.n, 0)::int old_reg, coalesce(b.l, 0)::int old_lost, coalesce(b.ni, 0)::int old_itu_reg, coalesce(b.li, 0)::int old_itu_lost,
               (coalesce(b.n, 0) - coalesce(b.n5, 0))::int old_reg_5y, (coalesce(b.l, 0) - coalesce(b.l5, 0))::int old_lost_5y,
               coalesce(sc.n, 0)::int old_class_reg, coalesce(sc.l, 0)::int old_class_lost
        from b asof left join sc on b.k = sc.k and b.cl = sc.cl and sc.dt < b.d
        order by 1) to '{out}' (format parquet, compression zstd)""")
