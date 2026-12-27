import { currentHold, type GateReviewRecord, type HoldFollowUp } from '@/modules/gates/model';
import { closingGate, isActiveProject, type PrismProject } from '@/modules/projects/model';

export interface UpcomingGate {
  project: PrismProject;
  gate: number;
  /** YYYY-MM-DD. */
  date: string;
  hold?: HoldFollowUp;
}

/**
 * The gate reviews planned from `today` through `days` days on, soonest first. A project's date is its
 * Hold deadline, then its next gate date, else the planned date of the closing gate. One already missed is the
 * gate monitor's to flag. `today` is YYYY-MM-DD.
 */
export function upcomingGates(projects: readonly PrismProject[], today: string, days: number, reviews: readonly GateReviewRecord[] = []): UpcomingGate[] {
  const last = new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
  return projects
    .filter(isActiveProject)
    .flatMap((project) => {
      const gate = closingGate(project.processVariant, project.stage);
      const hold = currentHold(project, reviews);
      const date = gate === null ? undefined : (hold?.reviewBy ?? project.nextGateDate ?? project.projectedGateDates?.[String(gate)]);
      return gate !== null && date !== undefined && date >= today && date <= last ? [{ project, gate, date, ...(hold && { hold }) }] : [];
    })
    .toSorted((a, b) => a.date.localeCompare(b.date));
}
