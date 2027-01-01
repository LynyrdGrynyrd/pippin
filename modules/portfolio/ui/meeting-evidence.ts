import { BROWSER_REVIEWER, discussion } from '@/modules/gates/model';
import { sourceComparison, type PrismProject } from '@/modules/projects/model';
import type { StatusTone } from '@/shared/components/StatusBadge';
import { formatDate } from '@/shared/lib/format-utils';

interface EvidenceLine {
  value: string;
  tone: StatusTone;
  context: string;
  href: string;
}

/** Export status only. Proposal terms, replies and source text belong on their original screens. */
export function proposalLine(project: PrismProject, previous: string | null, today: string): EvidenceLine | null {
  if (!project.gateDiscussion?.length) return null;
  const { request, answer } = discussion(project, previous);
  if (!request) return null;
  const { due, to } = request.action;
  const late = due && due < today;
  const [tone, value]: [StatusTone, string] =
    answer?.action.kind === 'approve' ? ['success', 'Proposal approved'] :
    answer?.action.kind === 'withdraw' ? ['neutral', 'Proposal withdrawn'] :
    answer?.action.kind === 'changes' ? ['warning', 'Changes requested'] :
    late ? ['danger', 'Review overdue'] : ['info', 'Awaiting review'];
  const local = request.author.id === BROWSER_REVIEWER || to.id === BROWSER_REVIEWER;
  return {
    tone, value,
    context: ['Gate ' + request.gate, 'Reviewer · ' + to.name, !answer && due && 'Due ' + formatDate(due),
      local && 'Browser entry · unverified'].filter(Boolean).join(' · '),
    href: '/pipeline/' + encodeURIComponent(project.id) + '#discussion-' + encodeURIComponent(request.id),
  };
}

export function sourceLine(project: PrismProject): (EvidenceLine & { needsReview: boolean }) | null {
  if (!project.financials.importEvidence?.length) return null;
  const { total, changed, blank, unavailable } = sourceComparison(project);
  if (!total) return null;
  const needsReview = changed > 0 || unavailable > 0;
  const value = changed ? changed + ' changed' : unavailable ? 'Unconfirmed' : total + ' matched';
  return {
    value, needsReview, tone: needsReview ? 'warning' : 'neutral',
    context: [total + (total === 1 ? ' imported field' : ' imported fields'),
      blank && blank + ' now blank', unavailable && unavailable + ' cannot be compared'].filter(Boolean).join(' · '),
    href: '/migration#' + encodeURIComponent('sources-' + project.id),
  };
}
