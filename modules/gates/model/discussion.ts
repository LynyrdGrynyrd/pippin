import type { DiscussionEntry, PrismProject } from '@/modules/projects/model';
import { reviewGate } from './decision-outcome';

export const BROWSER_REVIEWER = 'local-browser';

/** A browser can restore local assignments. No file can authenticate a team member's signature. */
export function importedDiscussion(project: PrismProject, destination: 'browser' | 'team'): PrismProject {
  const { gateDiscussion } = project;
  if (!gateDiscussion?.length) return project;
  return {
    ...project,
    gateDiscussion: gateDiscussion.map((entry) =>
      destination === 'browser' && entry.author.id === BROWSER_REVIEWER ? entry : { ...entry, imported: true }),
  };
}

type Request = DiscussionEntry & { action: Extract<DiscussionEntry['action'], { kind: 'request' }> };
const isRequest = (entry: DiscussionEntry): entry is Request => entry.action.kind === 'request';

/** Only the current gate and decision cycle can receive replies. Undo reopens the earlier cycle. */
export function discussion(project: PrismProject, after: string | null) {
  const gate = reviewGate(project);
  const all = project.gateDiscussion ?? [];
  const active = (entry: DiscussionEntry) => !entry.imported && gate === entry.gate && after === entry.after;
  const current = all.filter(active);
  const history = all.filter((entry) => !active(entry) && entry.action.kind !== 'seen');
  const request = current.findLast(isRequest);
  const answer = request && current.find((entry) => 'requestId' in entry.action && entry.action.requestId === request.id);
  return { all, gate, after, current, history, request, answer, pending: answer ? undefined : request };
}

type Discussion = ReturnType<typeof discussion>;

/** The assignment is cleared by a response. A new revision supersedes the previous response. */
export function notifications(thread: Discussion, member: string): DiscussionEntry[] {
  const seen = new Set(thread.current.flatMap(({ action, author }) =>
    author.id === member && action.kind === 'seen' ? [action.entryId] : []));
  return thread.current.filter((entry) => {
    if (entry === thread.pending) return thread.pending.action.to.id === member;
    if (seen.has(entry.id)) return false;
    if (entry.action.kind === 'comment') return entry.action.to?.id === member;
    return entry === thread.answer && entry.action.kind !== 'withdraw' && thread.request?.author.id === member;
  });
}

/** Team mode checks the actor and the chosen member against the directory again inside the write. */
export function discussionRefusal(thread: Discussion, entry: DiscussionEntry, role: 'viewer' | 'director' | 'evaluator' | null): string | null {
  const { author, action } = entry;
  if (role === 'viewer') return 'Viewers can only read the discussion.';
  if (entry.imported || entry.gate !== thread.gate || entry.after !== thread.after) return 'This gate has changed.';
  if (thread.all.some((known) => known.id === entry.id)) return 'This entry was already recorded.';
  if (role && 'to' in action && action.to?.id === author.id) return 'Choose a different team member.';
  switch (action.kind) {
    case 'request':
      if (role === 'evaluator') return 'Only a director can request approval.';
      return thread.pending ? 'A proposal is already awaiting review.' : null;
    case 'comment':
      return action.replyTo && !thread.current.some(({ id, action: parent }) => id === action.replyTo && parent.kind !== 'seen')
        ? 'The message you replied to is no longer in this discussion.' : null;
    case 'seen':
      return notifications(thread, author.id).some((item) => item.id === action.entryId && item !== thread.pending)
        ? null : 'This notification is no longer outstanding.';
    case 'withdraw':
    case 'changes':
    case 'approve':
      if (action.requestId !== thread.pending?.id) return 'This proposal is no longer awaiting review.';
      if (action.kind === 'withdraw') return role === 'evaluator' ? 'Only a director can withdraw a proposal.' : null;
      return author.id === thread.pending.action.to.id ? null : 'Only the assigned reviewer can answer.';
  }
}
