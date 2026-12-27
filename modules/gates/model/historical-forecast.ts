import { type PrismProject, PRISM_CRITERIA_VERSION } from '@/modules/projects/model';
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
  const approvals = new Map<string, GateReviewRecord>();
  const outcomes = new Map<string, PostLaunchReview>();
  for (const d of decisions.toSorted(byRecorded)) {
    if (d.gateNumber === gate && isGoDecision(d.decision)) approvals.set(d.projectId, d);
  }
  for (const r of reviews.toSorted(byReviewed)) {
    if (r.reviewType === 'final') outcomes.set(r.projectId, r);
  }
  const rows = projects.flatMap((project) => {
    const { id, name } = project;
    function skip(reason: string): never[] {
      excluded.push({ id, name, reason });
      return [];
    }
    const final = outcomes.get(id);
    if (!final) return [];
    const approval = approvals.get(id);
    const snapshot = approval?.snapshot;
    if (!approval || !snapshot || snapshot.gateNumber !== gate) return skip('Missing approval snapshot');
    if ((snapshot.financialContext?.trackType ?? project.trackType) !== 'commercial') return skip('Outside commercial track');
    const dates = [approval.reviewDate, approval.createdAt, snapshot.capturedAt].map(asDay);
    const answers = [final.reviewedAt, final.createdAt, final.updatedAt].map(asDay);
    if (![...dates, ...answers].every((d) => d && d <= today)) return skip('Invalid or future date');
    const day = dates.toSorted().at(-1)!;
    const known = answers.toSorted().at(-1)!;
    const launch = project.actualLaunchDate === undefined ? null : asDay(project.actualLaunchDate);
    if (day >= answers.toSorted()[0]! || (launch !== null && (day >= launch || launch > answers[0]!))) {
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
  return { rows, excluded };
}

export interface HistoricalForecast {
  day: string;
  known: string;
  met: boolean;
  pc: number | null;
}

export const MIN_HISTORY = 30;

/** Compare Pc with only verdicts available strictly before each approval day.
 * The mean squared probability error (Brier score) is zero for a perfect forecast.
 */
export function checkForecasts(rows: readonly HistoricalForecast[]) {
  const outcomes = rows.toSorted((a, b) => a.known.localeCompare(b.known));
  let known = 0;
  let successes = 0;
  let eligible = 0;
  let tested = 0;
  let hits = 0;
  let forecastLoss = 0;
  let baseLoss = 0;
  for (const row of rows.toSorted((a, b) => a.day.localeCompare(b.day))) {
    if (row.pc === null) continue;
    eligible++;
    while (known < outcomes.length && outcomes[known]!.known < row.day) {
      successes += Number(outcomes[known]!.met);
      known++;
    }
    if (known < MIN_HISTORY) continue;
    const actual = Number(row.met);
    tested++;
    hits += actual;
    forecastLoss += (row.pc - actual) ** 2;
    baseLoss += (successes / known - actual) ** 2;
  }
  return {
    eligible, tested, hits,
    forecastBrier: tested >= MIN_HISTORY ? forecastLoss / tested : null,
    baselineBrier: tested >= MIN_HISTORY ? baseLoss / tested : null,
  };
}
