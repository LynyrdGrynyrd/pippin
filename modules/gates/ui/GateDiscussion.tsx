'use client';

import { lazy, Suspense, useRef, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { useStore } from '@/composition/store';
import type { DiscussionEntry, DiscussionPerson, PrismProject } from '@/modules/projects/model';
import { allows } from '@/platform/auth/permissions';
import { StatusBadge, type StatusTone } from '@/shared/components/StatusBadge';
import { formatDate } from '@/shared/lib/format-utils';
import { newId } from '@/shared/lib/new-id';
import { Button } from '@/shared/ui/button';
import { BROWSER_REVIEWER, discussion, notifications } from '@/modules/gates/model/discussion';
import type { Intent } from './DiscussionForm';

const DiscussionForm = lazy(() => import('./DiscussionForm').then((m) => ({ default: m.DiscussionForm })));

const status: Record<Exclude<DiscussionEntry['action']['kind'], 'seen'>, [StatusTone, string]> = {
  request: ['info', 'Approval requested'],
  approve: ['success', 'Proposal approved'],
  changes: ['warning', 'Changes requested'],
  withdraw: ['neutral', 'Withdrawn'],
  comment: ['neutral', 'Comment'],
};

function Message({ entry, parent, archived }: { entry: DiscussionEntry; parent: DiscussionEntry | undefined; archived: boolean }) {
  const { action, author, at } = entry;
  if (action.kind === 'seen') return null;
  const [tone, label] = status[action.kind];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {archived && <span>Gate {entry.gate}</span>}
        {entry.imported && <strong>Imported · unverified</strong>}
        <StatusBadge tone={entry.imported ? 'neutral' : tone}>{label}</StatusBadge>
        <strong>{author.name}</strong>
        <time dateTime={at} className="text-xs text-muted-foreground">
          {formatDate(at)} · {new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </time>
      </div>
      {parent && 'text' in parent.action && (
        <a className="block truncate text-xs text-muted-foreground underline" href={'#discussion-' + encodeURIComponent(parent.id)}>
          In reply to {parent.author.name} · {parent.action.text}
        </a>
      )}
      {action.kind === 'request' && <p>Assigned to <strong>{action.to.name}</strong>{action.due && ` · Due ${formatDate(action.due)}`}</p>}
      <p className="whitespace-pre-wrap">
        {action.kind === 'comment' && action.to && <strong>@{action.to.name} </strong>}
        {action.text}
      </p>
    </>
  );
}

export function GateDiscussion({ project, after, disabled }: { project: PrismProject; after: string | null; disabled: boolean }) {
  const role = useStore((s) => s.viewerRole);
  const viewer = useStore((s) => s.viewer);
  const failed = useStore((s) => s.loadFailures.includes('gateReviews') || s.loadFailures.includes('projects'));
  const post = useStore((s) => s.postDiscussion);
  const [editing, setEditing] = useState<{ intent: Intent; gate: number; after: string | null; version: string } | null>(null);
  const [posting, setPosting] = useState<string | null>(null);
  const busy = posting !== null;
  const [refused, setRefused] = useState(false);
  const saving = useRef(false);
  const panel = useRef<HTMLElement>(null);
  // The project store is optimistic. Show the answer only once the write has succeeded.
  const thread = discussion(posting && project.gateDiscussion
    ? { ...project, gateDiscussion: project.gateDiscussion.filter(({ id }) => id !== posting) }
    : project, after);
  const { current, history, gate, pending } = thread;
  const member = viewer?.id ?? BROWSER_REVIEWER;
  const director = allows(role, 'edit:projects');
  const canPost = allows(role, 'run:prism') && !disabled && !failed && gate !== null;
  const inbox = new Set(notifications(thread, member));
  const byId = new Map(thread.all.map((entry) => [entry.id, entry]));
  if (!thread.all.length && !canPost && !editing) return null;
  const start = (intent: Intent) => {
    if (gate !== null) setEditing({ intent, gate, after, version: project.updatedAt });
    setRefused(false);
  };
  const close = () => {
    setEditing(null);
    setRefused(false);
    panel.current?.focus();
  };
  const submit = async (action: DiscussionEntry['action'], author: DiscussionPerson) => {
    const context = editing ?? { gate, after, version: project.updatedAt };
    if (!canPost || context.gate === null || saving.current) return;
    saving.current = true;
    const id = newId();
    setPosting(id);
    const stored = await post(project.id, context.version, {
      id, gate: context.gate, after: context.after, author, action,
    });
    saving.current = false;
    setPosting(null);
    if (stored) close();
    else setRefused(true);
  };
  const show = (entry: DiscussionEntry, archived: boolean) => {
    const { action } = entry;
    if (action.kind === 'seen') return null;
    const parent = 'requestId' in action ? action.requestId : action.kind === 'comment' ? action.replyTo : undefined;
    return (
      <li key={entry.id} id={'discussion-' + entry.id} tabIndex={-1}
        className={`flex min-w-0 scroll-mt-28 flex-col gap-1.5 py-3 wrap-anywhere target:bg-accent/10 ${parent ? 'ml-3 border-l pl-3' : ''}`}>
        <Message entry={entry} parent={parent ? byId.get(parent) : undefined} archived={archived} />
        {!archived && canPost && !editing && (
          <div className="flex flex-wrap items-center gap-2">
            {entry === pending && <>
              {pending.action.to.id === member && <>
                <Button size="sm" disabled={busy}
                  onClick={() => start({ kind: 'approve', requestId: entry.id, reviewer: pending.action.to.name })}>Approve proposal</Button>
                <Button size="sm" variant="outline" disabled={busy}
                  onClick={() => start({ kind: 'changes', requestId: entry.id, reviewer: pending.action.to.name })}>Return for changes</Button>
              </>}
              {director && <Button size="sm" variant="ghost" disabled={busy}
                onClick={() => start({ kind: 'withdraw', requestId: entry.id, reviewer: pending.action.to.name })}>Withdraw request</Button>}
            </>}
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => start({ kind: 'comment', replyTo: entry })}>Reply</Button>
            {inbox.has(entry) && entry !== pending && <Button size="sm" variant="outline" disabled={busy}
              onClick={() => void submit({ kind: 'seen', entryId: entry.id }, viewer ?? { id: member, name: 'This browser' })}>Mark as read</Button>}
          </div>
        )}
      </li>
    );
  };
  const obsolete = editing && 'requestId' in editing.intent && editing.intent.requestId !== pending?.id;
  const occupied = editing?.intent.kind === 'request' && !!pending;
  const stale = editing && !busy && (obsolete || occupied || editing.version !== project.updatedAt || editing.after !== after || editing.gate !== gate);
  return (
    <section ref={panel} tabIndex={-1} aria-label="Gate discussion" data-editing={editing || busy ? 'true' : undefined}
      className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-sm print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <MessageSquare className="size-4" aria-hidden="true" />
        <strong className="mr-auto">{gate ? `Gate ${gate} discussion` : 'Gate discussion'}</strong>
        {!viewer && <span className="text-muted-foreground">Local · unverified names</span>}
        {canPost && !editing && <>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => start({ kind: 'comment' })}>Add comment</Button>
          {director && !pending && (
            <Button size="sm" variant="outline" disabled={busy}
              onClick={() => start({ kind: 'request', ...(thread.request && { previous: thread.request.action.text }) })}>
              {thread.request ? 'Request revised approval' : 'Request approval'}
            </Button>
          )}
        </>}
      </div>
      {current.length > 0 && <ol className="divide-y">{current.map((entry) => show(entry, false))}</ol>}
      {(editing?.intent.kind === 'request' || editing?.intent.kind === 'approve') &&
        <p>Approval covers this proposal only. Record the gate decision separately.</p>}
      {busy && <p role="status">Saving…</p>}
      {refused && !stale && !busy && <p role="alert">Could not save. Check the latest discussion and your permissions before retrying.</p>}
      {stale && <div className="flex flex-wrap items-center gap-2" role="alert">
        {obsolete ? 'This proposal is no longer pending. Copy your note before closing.'
          : occupied ? 'Another proposal is already pending. Copy your draft before closing.'
            : 'The project changed. Your draft is still here.'}
        {!obsolete && !occupied && editing.gate === gate && editing.after === after &&
          <Button size="sm" variant="outline" onClick={() => {
            setRefused(false);
            setEditing({ ...editing, version: project.updatedAt });
          }}>Use latest version</Button>}
      </div>}
      {editing && <Suspense fallback={<p>Opening…</p>}>
        <DiscussionForm intent={editing.intent} busy={busy} blocked={!!stale || !canPost} onSend={submit} onCancel={close} />
      </Suspense>}
      {history.length > 0 && <details>
        <summary className="cursor-pointer">Earlier discussions ({history.length})</summary>
        <ol className="divide-y">{history.map((entry) => show(entry, true))}</ol>
      </details>}
    </section>
  );
}
