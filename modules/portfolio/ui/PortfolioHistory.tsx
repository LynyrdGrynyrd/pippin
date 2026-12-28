'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useStore } from '@/composition/store';
import { allows } from '@/platform/auth/permissions';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { formatCurrency, formatDate, labelize, NO_VALUE } from '@/shared/lib/format-utils';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { capturePortfolio, comparePortfolios, snapshotSummary } from '@/modules/portfolio/model/portfolio-snapshot';
import type { PortfolioSnapshot, SnapshotSummary } from '@/modules/portfolio/model/snapshot-schema';

const money = (n: number | null) => n === null ? NO_VALUE : formatCurrency(n);
const signed = (n: number | null) => n !== null && n > 0 ? '+' + money(n) : money(n);
const title = (s: Pick<PortfolioSnapshot, 'label' | 'capturedAt'>) => s.label + ' · ' + formatDate(s.capturedAt);

function Comparison({ before, after }: { before: PortfolioSnapshot; after: PortfolioSnapshot }) {
  const { changes, added, removed, comparable, ecvChange } = comparePortfolios(before, after);
  return (
    <div className="space-y-3 text-sm">
      <p className="font-medium">{title(before)} → {title(after)}</p>
      <p><strong className="text-lg tabular-nums">{signed(ecvChange)}</strong> comparable ECV change · {comparable} comparable · {added} added · {removed} left the pipeline</p>
      <p className="text-muted-foreground">Includes only projects with a value and no warnings at both dates. Variance is the estimate minus the approved budget. A dash means no figure was recorded.</p>
      <ul className="divide-y">
        {changes.map(({ id, before: a, after: b, delta, comparable: included, revisions }) => {
          const flags = [...new Set([...(a?.warnings ?? []), ...(b?.warnings ?? [])])];
          const inputs = a && b ? Object.keys(b.inputs).filter((key) => a.inputs[key] !== b.inputs[key]) : [];
          return (
            <li key={id} className="break-inside-avoid py-3">
              <div className="flex flex-wrap justify-between gap-x-2">
                <strong>{b?.name ?? a?.name}</strong>
                <span className="tabular-nums">{!a ? 'Added' : !b ? 'Left pipeline' : signed(delta)}{!included && a && b && ' · excluded'}</span>
              </div>
              <p className="text-muted-foreground">
                {[a, b].map((item) => item ? [labelize(item.stage), labelize(item.status), money(item.ecv) + ' ECV'].join(' · ') : NO_VALUE).join(' → ')}
              </p>
              {flags.length > 0 && <p className="font-medium">{flags.join(' · ')}</p>}
              {revisions.map(({ prior, next, was, now }) => (
                <div key={next.stage} className="mt-2 rounded-md border p-3 tabular-nums">
                  <p className="font-medium">{next.stage} · approved budget {money(prior.plan)} → {money(next.plan)}</p>
                  <p>Estimate {money(prior.estimate)} → {money(next.estimate)} · variance {signed(was)} → {signed(now)}</p>
                  <p>Spent {money(prior.spent)} → {money(next.spent)} · remaining {money(prior.remaining)} → {money(next.remaining)}</p>
                </div>
              ))}
              {a && b && inputs.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer">Changed ECV inputs</summary>
                  {inputs.map((key) => {
                    const value = (x: number | undefined) => x == null ? NO_VALUE : key.startsWith('p') ? Number((100 * x).toFixed(3)) + '%' : money(x);
                    return <p key={key}>{key[0]!.toUpperCase() + key.slice(1)} {value(a.inputs[key])} → {value(b.inputs[key])}</p>;
                  })}
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A different pair or portfolio version remounts this view. Never show the old dates while waiting. */
function TeamComparison({ first, second, live }: { first: string; second?: string; live: PortfolioSnapshot }) {
  const read = useStore((s) => s.readSnapshot);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ before: PortfolioSnapshot; after: PortfolioSnapshot | null } | null>();
  useEffect(() => {
    let active = true;
    void Promise.all([read(first), second ? read(second) : null]).then(([before, after]) => {
      if (active) setResult(before && (!second || after) ? { before, after } : null);
    }, () => { if (active) setResult(null); });
    return () => { active = false; };
  }, [first, second, read, attempt]);
  if (result === undefined) return <p role="status">Loading comparison…</p>;
  if (!result) return (
    <div role="alert">
      This comparison could not be loaded. <Button variant="outline" size="sm" onClick={() => {
        setResult(undefined);
        setAttempt((n) => n + 1);
      }}>Retry comparison</Button>
    </div>
  );
  return <Comparison before={result.before} after={result.after ?? live} />;
}

type DateChoice = SnapshotSummary | PortfolioSnapshot;

export function PortfolioHistory() {
  const portfolio = useStore((s) => s.prismPortfolio);
  const history = portfolio?.snapshotIndex ?? portfolio?.snapshots;
  const projects = useStore((s) => s.prismProjects);
  const ready = useStore((s) => s.isHydrated && !s.loadFailures.includes('portfolio') && !s.loadFailures.includes('projects'));
  const canEdit = useStore((s) => allows(s.viewerRole, 'edit:portfolio-config'));
  const save = useStore((s) => s.saveSnapshot);
  const remove = useStore((s) => s.removeSnapshot);
  const [label, setLabel] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');
  const live = useMemo(() => capturePortfolio(projects, 'Current portfolio', 'current', new Date().toISOString()), [projects]);
  const ordered = useMemo<DateChoice[]>(() => (history ?? []).toSorted((a, b) => b.capturedAt.localeCompare(a.capturedAt)), [history]);
  const before = ordered.find((s) => s.id === from) ?? ordered[0];
  const later = before ? ordered.slice(0, ordered.indexOf(before)) : [];
  const after = later.find((s) => s.id === to) ?? live;

  return (
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <SectionHeader title="Portfolio History" className="mb-1" />
      <p className="text-sm text-muted-foreground">Snapshots cover all open projects, including those on hold, regardless of page filters.</p>
      {!ready ? <p role="status">History unavailable until the portfolio and projects load.</p> : (
        <>
          {canEdit && (
            <form data-editing={!!label || busy} className="flex flex-wrap items-end gap-2 print:hidden" onSubmit={async (event) => {
              event.preventDefault();
              if (busy || !label.trim()) return;
              setBusy(true);
              if (await save(label)) {
                setLabel(''); setFrom(''); setTo(''); setConfirm('');
                toast.success('Portfolio snapshot saved');
              }
              setBusy(false);
            }}>
              <label className="min-w-0 flex-1 basis-48 text-sm font-medium">Snapshot name
                <Input className="mt-1" placeholder="Quarterly review" required maxLength={100} value={label} disabled={busy} onChange={(e) => setLabel(e.target.value)} />
              </label>
              <Button type="submit" disabled={busy || !label.trim()}>Save snapshot</Button>
            </form>
          )}
          {before ? (
            <>
              <ol aria-label="Pipeline ECV over time" className="divide-y rounded-lg border px-3 text-sm">
                {[live, ...ordered].map((item) => {
                  const { value, valued, provisional, count } = 'items' in item ? snapshotSummary(item) : item;
                  return (
                    <li className="flex flex-wrap justify-between gap-x-2 py-2" key={item.id}>
                      <span>{item === live ? item.label : title(item)}</span>
                      <span className="tabular-nums">{money(value)} ECV · {valued} of {count} valued · {provisional} provisional</span>
                    </li>
                  );
                })}
              </ol>
              <div className="grid gap-3 text-sm sm:grid-cols-2 print:hidden">
                <label>Compare from
                  <select className="mt-1 block w-full rounded-md border bg-background p-2" value={before.id} onChange={(e) => { setFrom(e.target.value); setTo(''); setConfirm(''); }}>
                    {ordered.map((s) => <option value={s.id} key={s.id}>{title(s)}</option>)}
                  </select>
                </label>
                <label>Compare to
                  <select className="mt-1 block w-full rounded-md border bg-background p-2" value={after.id} onChange={(e) => setTo(e.target.value)}>
                    {[live, ...later].map((s) => <option value={s.id} key={s.id}>{s === live ? s.label : title(s)}</option>)}
                  </select>
                </label>
              </div>
              {'items' in before && 'items' in after ? (
                <Comparison before={before} after={after} />
              ) : !busy && (
                <TeamComparison key={JSON.stringify([portfolio?.updatedAt, before.id, after.id])}
                  first={before.id} {...(after === live ? {} : { second: after.id })} live={live} />
              )}
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  {confirm !== before.id ? <Button variant="outline" size="sm" onClick={() => setConfirm(before.id)}>Remove snapshot</Button> : (
                    <>
                      <p className="text-sm">Permanently remove {before.label}?</p>
                      <Button disabled={busy} variant="destructive" size="sm" onClick={async () => {
                        setBusy(true);
                        if (await remove(before.id)) { setFrom(''); setTo(''); setConfirm(''); toast.success('Snapshot removed'); }
                        setBusy(false);
                      }}>Confirm removal</Button>
                      <Button disabled={busy} variant="outline" size="sm" onClick={() => setConfirm('')}>Cancel</Button>
                    </>
                  )}
                </div>
              )}
            </>
          ) : <p className="text-sm">No snapshots yet. Save one to compare budgets and expected value over time.</p>}
        </>
      )}
    </div>
  );
}
