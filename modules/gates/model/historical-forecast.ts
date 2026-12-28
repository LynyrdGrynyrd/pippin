import { isActiveProject, type PrismProject, PRISM_CRITERIA_VERSION } from '@/modules/projects/model';
import { PRISM_CRITERIA } from '@/modules/prism/model';
import { localDay } from '@/shared/lib/format-utils';
import { type GateReviewRecord, byRecorded, isGoDecision } from './gate-review';
import { byReviewed, type PostLaunchReview } from './post-launch-review';
import { enteredChance } from './stage-record';

function asDay(stamp: string) {
  const date = stamp.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(stamp)) || !Number.isFinite(Date.parse(date))
    || new Date(date).toISOString().slice(0, 10) !== date) return '';
  return localDay(stamp);
}

/** A later reapproval supersedes the entire prior forecast, even if the new scorecard is missing. */
export function historyAtGate(projects: readonly PrismProject[], decisions: readonly GateReviewRecord[],
  reviews: readonly PostLaunchReview[], gate: number, today: string) {
  const excluded: { id: string; name: string; reason: string }[] = [];
  const pending: { id: string; name: string; initial: boolean }[] = [];
  const initial = new Set<string>();
  const approvals = new Map<string, GateReviewRecord>();
  const outcomes = new Map<string, PostLaunchReview>();
  for (const d of decisions.toSorted(byRecorded)) {
    if (d.gateNumber === gate && isGoDecision(d.decision)) approvals.set(d.projectId, d);
  }
  for (const r of reviews.toSorted(byReviewed)) {
    if (r.reviewType === 'final') outcomes.set(r.projectId, r);
    else initial.add(r.projectId);
  }
  const rows = projects.flatMap((project) => {
    const { id, name } = project;
    function skip(reason: string): never[] {
      excluded.push({ id, name, reason });
      return [];
    }
    const final = outcomes.get(id);
    if (!final) {
      // Collect misses as well as successes, even for a launch whose approval can't be scored.
      if (project.stage === 'post-launch' && project.trackType === 'commercial') {
        if (project.status === 'completed') return skip('Completed without a Final review');
        if (isActiveProject(project)) pending.push({ id, name, initial: initial.has(id) });
      }
      return [];
    }
    const approval = approvals.get(id);
    const snapshot = approval?.snapshot;
    if (!approval || !snapshot || snapshot.gateNumber !== gate) return skip('Missing approval snapshot');
    if ((snapshot.financialContext?.trackType ?? project.trackType) !== 'commercial') return skip('Outside commercial track');
    const dates = [approval.reviewDate, approval.createdAt, snapshot.capturedAt].map(asDay);
    const answers = [final.reviewedAt, final.createdAt, final.updatedAt].map(asDay);
    if (![...dates, ...answers].every((d) => d && d <= today)) return skip('Invalid or future date');
    const day = dates.toSorted().at(-1)!;
    const known = answers.toSorted().at(-1)!;
    const launches = [project.actualLaunchDate, final.actualLaunchDate].flatMap((stamp) => stamp === undefined ? [] : [asDay(stamp)]);
    if (day >= answers.toSorted()[0]! || launches.some((launch) => day >= launch || launch > answers[0]!)) {
      return skip('Approval must precede launch and outcome');
    }
    const { mainScores, criteriaVersion } = snapshot;
    const scored = mainScores && criteriaVersion === PRISM_CRITERIA_VERSION &&
      PRISM_CRITERIA.every(({ id }) => (mainScores[id] ?? -1) >= 0 && (mainScores[id] ?? 11) <= 10);
    const pc = enteredChance(snapshot, 'probabilityCommercialSuccess');
    return [{
      id, name, day, year: day.slice(0, 4), known, met: final.metFinancialObjectives,
      pc: pc !== null && pc >= 0 && pc <= 1 ? pc : null,
      mainScores: scored ? mainScores : null,
    }];
  });
  return { rows, excluded, pending };
}

export interface HistoricalForecast {
  day: string;
  known: string;
  met: boolean;
  pc: number | null;
}

export const MIN_HISTORY = 30;

const tally = () => ({ matched: 0, eligible: 0, tested: 0, hits: 0, forecastLoss: 0, baseLoss: 0 });

function scores({ matched, eligible, tested, hits, forecastLoss, baseLoss }: ReturnType<typeof tally>) {
  return {
    matched, eligible, tested, hits,
    forecastBrier: tested >= MIN_HISTORY ? forecastLoss / tested : null,
    baselineBrier: tested >= MIN_HISTORY ? baseLoss / tested : null,
  };
}

/** Compare Pc with only verdicts available strictly before each approval day.
 * Split the results by approval year without restarting the earlier history each January.
 * The mean squared probability error (Brier score) is zero for a perfect forecast.
 */
export function checkForecasts(rows: readonly HistoricalForecast[]) {
  const outcomes = rows.toSorted((a, b) => a.known.localeCompare(b.known));
  let known = 0;
  let successes = 0;
  const total = tally();
  const years = new Map<string, ReturnType<typeof tally>>();
  for (const row of rows.toSorted((a, b) => a.day.localeCompare(b.day))) {
    const year = row.day.slice(0, 4);
    const group = years.get(year) ?? tally();
    years.set(year, group);
    while (known < outcomes.length && outcomes[known]!.known < row.day) {
      successes += Number(outcomes[known]!.met);
      known++;
    }
    for (const counts of [group, total]) {
      counts.matched++;
      if (row.pc === null) continue;
      counts.eligible++;
      if (known < MIN_HISTORY) continue;
      const actual = Number(row.met);
      counts.tested++;
      counts.hits += actual;
      counts.forecastLoss += (row.pc - actual) ** 2;
      counts.baseLoss += (successes / known - actual) ** 2;
    }
  }
  return { ...scores(total), years: Array.from(years, ([year, counts]) => ({ year, ...scores(counts) })) };
}
