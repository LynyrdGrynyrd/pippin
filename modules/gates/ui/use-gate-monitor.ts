'use client';

import { useMemo } from 'react';
import { useStore } from '@/composition/store';
import { currentHold } from '@/modules/gates/model/gate-review';
import { reviewGate } from '@/modules/gates/model/decision-outcome';
import { monitorProject, type GateMonitorReading } from '@/modules/gates/model/gate-monitor';
import type { PrismProject } from '@/modules/projects/model';
import { todayIso } from '@/shared/lib/format-utils';
import { useGateReviews } from './GateConditions';

/** Dashboard and meeting pack use the same signals and order, due Hold dates first. */
export function useGateAgenda(projects: PrismProject[], incomplete: boolean) {
  const { reviews, hydrated } = useGateReviews();
  // A failed refresh leaves the last successful read in the store.
  const failed = useStore((s) => s.loadFailures.includes('gateReviews'));
  const ready = hydrated && !failed && !incomplete;
  const scorecards = useStore((s) => s.scorecards);
  const today = todayIso();
  const flagged = useMemo(() => {
    if (!ready) return [];
    return projects
      .flatMap((project) => {
        const gate = reviewGate(project);
        if (gate === null) return [];
        const signals = monitorProject(project, reviews, today, scorecards)?.signals ?? [];
        const hold = currentHold(project, reviews);
        return signals.length > 0 ? [{ project, gate, signals, ...(hold && { hold }) }] : [];
      })
      .toSorted((a, b) => {
        const aDue = a.hold && a.hold.reviewBy <= today ? a.hold.reviewBy : '';
        const bDue = b.hold && b.hold.reviewBy <= today ? b.hold.reviewBy : '';
        if (aDue && bDue) return aDue.localeCompare(bDue);
        return aDue ? -1 : bDue ? 1 : b.signals.length - a.signals.length;
      });
  }, [ready, projects, reviews, scorecards, today]);
  return { flagged, ready, unavailable: failed || incomplete };
}

/**
 * What the gate monitor reads on a project today, for its page, its gate review form and its one-pager,
 * so all three show one list. Null where no gate review is ahead, and until the reviews have loaded.
 */
export function useGateMonitor(project: PrismProject): GateMonitorReading | null {
  const { reviews, hydrated } = useGateReviews();
  const scorecards = useStore((s) => s.scorecards);
  return useMemo(
    () => (hydrated ? monitorProject(project, reviews, todayIso(), scorecards) : null),
    [project, reviews, hydrated, scorecards],
  );
}
