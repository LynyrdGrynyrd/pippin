'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from '@/composition/store';
import { latestSnapshot } from '@/modules/portfolio/model/executive-dashboard';
import type { PortfolioSnapshot, SnapshotSummary } from '@/modules/portfolio/model/snapshot-schema';
import { Button } from '@/shared/ui/button';

type Render = (snapshot: PortfolioSnapshot | undefined) => ReactNode;

/** Remount on portfolio revision so a failed refresh can never show a stale comparison. */
function TeamCapture({ latest, children }: { latest: SnapshotSummary; children: Render }) {
  const read = useStore((s) => s.readSnapshot);
  const [attempt, setAttempt] = useState(0);
  const [before, setBefore] = useState<PortfolioSnapshot | null>();
  useEffect(() => {
    let current = true;
    void read(latest.id).then((item) => {
      if (current) setBefore(item && item.id === latest.id && item.capturedAt === latest.capturedAt &&
        item.label === latest.label && item.items.length === latest.count ? item : null);
    }, () => { if (current) setBefore(null); });
    return () => { current = false; };
  }, [latest, read, attempt]);
  if (before === undefined) return <p role="status">Loading comparison…</p>;
  if (!before) return (
    <div role="alert">
      The latest snapshot could not be loaded.{' '}
      <Button className="print:hidden" size="sm" variant="outline" onClick={() => {
        setBefore(undefined);
        setAttempt((n) => n + 1);
      }}>Retry comparison</Button>
    </div>
  );
  return children(before);
}

/** A summary can count projects but cannot establish whether a given project was captured. */
export function PortfolioBaseline({ children }: { children: Render }) {
  const portfolio = useStore((s) => s.prismPortfolio);
  const latest = latestSnapshot(portfolio);
  if (!latest || 'items' in latest) return children(latest);
  return <TeamCapture key={JSON.stringify([portfolio?.updatedAt, latest.id])} latest={latest}>{children}</TeamCapture>;
}
