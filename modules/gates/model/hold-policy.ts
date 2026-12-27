import { changesStanding, editRefusal, type PrismProject } from '@/modules/projects/model';
import { decisionOutcome, recycleStages, reviewGate } from './decision-outcome';
import { heldConditions } from './gate-conditions';
import { byRecorded, hasGateHold, isGoDecision, validHold, type GateReviewRecord } from './gate-review';

export function heldEditRefusal(stored: PrismProject, edited: PrismProject, reviews: readonly GateReviewRecord[]): string | null {
  if (!changesStanding(edited, stored) || !hasGateHold(stored, reviews)) return null;
  return editRefusal(edited, stored, { heldByGate: true });
}

type Position = Pick<PrismProject, 'stage' | 'status' | 'gateNumber'>;
function matches(actual: Position | undefined, expected: Position): boolean {
  return actual?.stage === expected.stage && actual.gateNumber === expected.gateNumber && actual.status === expected.status;
}

/** Check new decisions only. Earlier Hold records without terms remain readable. */
export function holdDecisionRefusal(
  stored: PrismProject,
  project: PrismProject,
  review: GateReviewRecord,
  reviews: readonly GateReviewRecord[],
): string | null {
  const held = hasGateHold(stored, reviews);
  if (!held && review.decision !== 'hold' && project.status !== 'on-hold') return null;
  const latest = reviews.filter((r) => r.projectId === stored.id).toSorted(byRecorded).at(-1);
  if (latest && byRecorded(review, latest) < 0) return 'This decision would precede the last recorded review.';
  if (review.decision === 'hold' && !validHold(review.after?.hold, review.reviewDate)) {
    return 'A Hold needs an owner, a review date and a reopening test.';
  }
  if (review.rationale.trim().length < 20) return 'Explain the decision in at least 20 characters.';
  if (review.decision === 'recycle' && !recycleStages(stored).includes(project.stage)) return 'Recycle cannot advance the project.';
  if (isGoDecision(review.decision)) {
    const restated = new Set(review.decision === 'conditional-go' ? review.conditions?.map((c) => c.id) : []);
    if (heldConditions(reviews, project, review.reviewDate).some(({ condition, status }) => status !== 'met' && !restated.has(condition.id))) {
      return 'Mark each open condition met, or restate it under a Conditional Go.';
    }
  }
  const expected = decisionOutcome(stored, review.decision, project.stage);
  if (review.projectId !== stored.id || review.gateNumber !== reviewGate(stored) || stored.processVariant !== project.processVariant ||
      !matches(review.before, stored) || !matches(project, expected) || !matches(review.after, expected)) {
    return 'The decision must match the current gate and recorded project state.';
  }
  return null;
}

/** Undo must restore the exact standing and remove the matching review together. */
export function canUndoReview(id: string, restored: PrismProject, reviews: readonly GateReviewRecord[]): boolean {
  const last = reviews.filter((r) => r.projectId === restored.id).toSorted(byRecorded).at(-1);
  return last?.id === id && matches(last.before, restored);
}
