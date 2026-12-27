import { trackFitsVariant, type PrismProject } from './prism-project';
import { allowedStageMoves, stagesFor } from './stage-gate-map';

type Placed = Pick<PrismProject, 'processVariant' | 'stage'> & Partial<Pick<PrismProject, 'status' | 'gateNumber'>>;

export function changesStanding(edited: Placed, before: Placed): boolean {
  return edited.status !== before.status || edited.stage !== before.stage
    || edited.processVariant !== before.processVariant || edited.gateNumber !== before.gateNumber;
}

/**
 * Why an edit may not turn the project `before` into `edited`, in the words people are told; null when it
 * may: the process must fit the track and have the stage, and only a recorded gate decision
 * (`viaGateDecision`) may take the project past a gate, forward or back (`allowedStageMoves`).
 */
export function editRefusal(
  edited: Placed & Pick<PrismProject, 'trackType'>,
  before: Placed,
  { viaGateDecision = false, heldByGate = false }: { viaGateDecision?: boolean; heldByGate?: boolean } = {},
): string | null {
  if (!viaGateDecision && heldByGate && changesStanding(edited, before)) {
    return 'Record a gate review to resolve the Hold before changing the status, stage or process.';
  }
  if (!trackFitsVariant(edited)) return 'AI-adoption projects, and only they, run on the RAPID process.';
  if (!stagesFor(edited.processVariant).includes(edited.stage)) return 'That process variant has no stage for this project.';
  if (!viaGateDecision && !allowedStageMoves(before).includes(edited.stage)) return 'Moving to that stage takes a gate decision.';
  return null;
}
