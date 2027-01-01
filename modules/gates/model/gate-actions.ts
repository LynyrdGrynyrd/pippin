import { csvRow, isActiveProject, type PrismProject } from '@/modules/projects/model';
import { labelize } from '@/shared/lib/format-utils';
import { heldConditions, linkedCustomer } from './gate-conditions';
import { gateHoldReview, type GateReviewRecord } from './gate-review';

export const DEADLINES = ['Overdue', 'Due today', 'Upcoming', 'No date'] as const;
type Deadline = (typeof DEADLINES)[number];

export interface GateAction {
  project: PrismProject;
  review: GateReviewRecord;
  conditionId: string | null;
  kind: 'Condition' | 'Hold review';
  task: string | null;
  milestone: string | null;
  owner: string | null;
  due: string | null;
  status: Deadline;
}

function deadline(due: string | undefined, today: string): Deadline {
  if (!due) return 'No date';
  return due === today ? 'Due today' : due < today ? 'Overdue' : 'Upcoming';
}

/** Live obligations across all dates. A restatement replaces the earlier terms. A manual pause has no Hold record. */
export function openGateActions(projects: readonly PrismProject[], reviews: readonly GateReviewRecord[], today: string): GateAction[] {
  const byProject = new Map<string, GateReviewRecord[]>();
  for (const review of reviews) {
    const group = byProject.get(review.projectId);
    if (group) group.push(review);
    else byProject.set(review.projectId, [review]);
  }
  const actions: GateAction[] = [];
  for (const project of projects) {
    const own = byProject.get(project.id);
    if (!own || !isActiveProject(project)) continue;
    for (const { condition, review, status } of heldConditions(own, project, today)) {
      if (status === 'met') continue;
      const customer = linkedCustomer(condition, project);
      const stage = condition.qualificationLink?.stage;
      actions.push({
        kind: 'Condition', project, review, conditionId: condition.id, task: condition.text,
        milestone: customer && stage ? customer.customer + ' · ' + labelize(stage) : null,
        owner: condition.owner, due: condition.dueDate, status: deadline(condition.dueDate, today),
      });
    }
    const review = gateHoldReview(project, own);
    if (review) {
      const terms = review.after?.hold;
      actions.push({
        kind: 'Hold review', project, review, conditionId: null, task: terms?.reopenWhen ?? null,
        milestone: null, owner: terms?.owner ?? null, due: terms?.reviewBy ?? null,
        status: deadline(terms?.reviewBy, today),
      });
    }
  }
  return actions.sort((a, b) => {
    if (a.due === b.due) return a.project.name.localeCompare(b.project.name);
    if (!a.due || !b.due) return a.due ? -1 : 1;
    return a.due < b.due ? -1 : 1;
  });
}

export function gateActionsCsv(actions: readonly GateAction[]): string {
  return [
    csvRow(['Project', 'Gate', 'Action', 'Condition or reopening test', 'Customer milestone', 'Owner', 'Due date', 'Status', 'Review date', 'Project ID', 'Review ID', 'Condition ID']),
    ...actions.map(({ project, review, kind, task, milestone, owner, due, status, conditionId }) =>
      csvRow([project.name, review.gateNumber, kind, task, milestone, owner, due, status, review.reviewDate, project.id, review.id, conditionId])),
  ].join('\r\n');
}
