import { describe, expect, it } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { PrismProjectSchema, type DiscussionEntry } from '@/modules/projects/model';
import { discussion, discussionRefusal, notifications } from '../discussion';

const director = { id: 'd', name: 'Drew' };
const reviewer = { id: 'e', name: 'Eli' };
const at = '2026-12-01T12:00:00.000Z';
const request: DiscussionEntry = {
  id: 'request', gate: 4, after: null, at, author: director,
  action: { kind: 'request', text: 'Approve the testing scope', to: reviewer, due: '2026-12-15' },
};
const approval: DiscussionEntry = {
  ...request, id: 'answer', author: reviewer, action: { kind: 'approve', text: 'Scope agreed', requestId: request.id },
};
const mention: DiscussionEntry = {
  ...request, id: 'question', action: { kind: 'comment', text: 'Did you review the specification?', to: reviewer, replyTo: request.id },
};
const project = (...gateDiscussion: DiscussionEntry[]) => makeProject({ gateDiscussion });

describe('gate collaboration', () => {
  it('reads historic projects unchanged and keeps requests, replies and responses on the project', () => {
    expect(PrismProjectSchema.parse(makeProject())).not.toHaveProperty('gateDiscussion');
    const entries = [request, mention, approval];
    expect(PrismProjectSchema.parse(project(...entries)).gateDiscussion).toEqual(entries);
    expect(PrismProjectSchema.safeParse(project({ ...mention, action: { kind: 'comment', text: '   ' } })).success).toBe(false);
    expect(PrismProjectSchema.safeParse(project(request, request)).success).toBe(false);
  });

  it('only the assigned reviewer answers the current revision and only once', () => {
    const pending = discussion(project(request), null);
    expect(discussionRefusal(pending, approval, 'evaluator')).toBeNull();
    expect(discussionRefusal(pending, approval, 'viewer')).toBeTruthy();
    expect(discussionRefusal(pending, { ...approval, author: director }, 'director')).toBeTruthy();
    expect(discussionRefusal(pending, { ...request, id: 'another' }, 'director')).toBeTruthy();
    const done = discussion(project(request, approval), null);
    expect(done.pending).toBeUndefined();
    expect(discussionRefusal(done, { ...approval, id: 'again' }, 'evaluator')).toBeTruthy();
    expect(discussionRefusal(done, { ...request, id: 'next' }, 'director')).toBeNull();
    expect(discussionRefusal(done, { ...request, id: 'next' }, 'evaluator')).toBeTruthy();
    expect(discussionRefusal(done, { ...request, id: 'next', author: reviewer }, 'director')).toBeTruthy();
  });

  it('keeps a returned revision and routes work back to the requester', () => {
    const returned: DiscussionEntry = { ...approval, action: { kind: 'changes', text: 'Add retest', requestId: request.id } };
    const revision = { ...request, id: 'revision' };
    const changes = discussion(project(request, returned), null);
    expect(notifications(changes, director.id)).toEqual([returned]);
    expect(notifications(changes, reviewer.id)).toEqual([]);
    const revised = discussion(project(request, returned, revision), null);
    expect(notifications(revised, director.id)).toEqual([]);
    expect(notifications(revised, reviewer.id)).toEqual([revision]);
    expect(discussionRefusal(revised, { ...approval, id: 'late' }, 'evaluator')).toBeTruthy();
  });

  it('keeps replies attached to the same gate and makes mention notifications individually dismissible', () => {
    const current = discussion(project(request, mention), null);
    expect(notifications(current, reviewer.id)).toEqual([request, mention]);
    const seen: DiscussionEntry = { ...approval, id: 'seen', action: { kind: 'seen', entryId: mention.id } };
    expect(discussionRefusal(current, seen, 'evaluator')).toBeNull();
    expect(discussionRefusal(current, { ...seen, author: director }, 'director')).toBeTruthy();
    expect(notifications(discussion(project(request, mention, seen), null), reviewer.id)).toEqual([request]);
    const later = discussion(project(request), 'hold-1');
    expect(later.history).toEqual([request]);
    expect(notifications(later, reviewer.id)).toEqual([]);
    expect(discussionRefusal(later, { ...mention, after: 'hold-1' }, 'director')).toBeTruthy();
    expect(discussionRefusal(later, approval, 'evaluator')).toBeTruthy();
    expect(notifications(discussion(project({ ...request, imported: true }), null), reviewer.id)).toEqual([]);
  });
});
