'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { useStore } from '@/composition/store';
import type { DiscussionEntry, DiscussionPerson } from '@/modules/projects/model';
import { hasLikelyYear } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Textarea } from '@/shared/ui/textarea';
import { BROWSER_REVIEWER } from '@/modules/gates/model/discussion';

type Action = DiscussionEntry['action'];
type Kind = Exclude<Action['kind'], 'seen'>;
export type Intent = { kind: 'comment'; replyTo?: DiscussionEntry }
  | { kind: 'request'; previous?: string }
  | { kind: 'changes' | 'approve' | 'withdraw'; requestId: string; reviewer: string };

const fields: Record<Kind, [string, string, string]> = {
  request: ['Request approval', 'Proposal', 'Send request'],
  comment: ['Add comment', 'Comment', 'Post comment'],
  approve: ['Approve proposal', 'Approval note', 'Confirm approval'],
  changes: ['Return for changes', 'Changes needed', 'Send back'],
  withdraw: ['Withdraw request', 'Reason for withdrawal', 'Confirm withdrawal'],
};

export function DiscussionForm({ intent, busy, blocked, onSend, onCancel }: {
  intent: Intent;
  busy: boolean;
  blocked: boolean;
  onSend: (action: Action, author: DiscussionPerson) => void;
  onCancel: () => void;
}) {
  const { kind } = intent;
  const [title, prompt, submit] = fields[kind];
  const viewer = useStore((s) => s.viewer);
  const [text, setText] = useState(intent.kind === 'request' ? intent.previous ?? '' : '');
  const [name, setName] = useState(intent.kind === 'changes' || intent.kind === 'approve' ? intent.reviewer : 'This browser');
  const [due, setDue] = useState('');
  const [target, setTarget] = useState('');
  const [people, setPeople] = useState<DiscussionPerson[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const id = useId();
  const showPicker = kind === 'request' || kind === 'comment';
  useEffect(() => {
    if (!viewer || !showPicker) return;
    const controller = new AbortController();
    void fetch('/api/dal/members?reviewers', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('Could not read reviewers');
        const rows: DiscussionPerson[] = await res.json();
        if (!controller.signal.aborted) setPeople(rows);
      })
      .catch(() => { if (!controller.signal.aborted) setUnavailable(true); });
    return () => controller.abort();
  }, [viewer, showPicker]);
  const to = viewer ? people.find((member) => member.id === target)
    : target.trim() ? { id: BROWSER_REVIEWER, name: target.trim() } : undefined;
  const valid = !blocked && text.trim() && (viewer || name.trim()) && (kind !== 'request' || to) && (!due || hasLikelyYear(due));
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || busy) return;
    const author = viewer ?? { id: BROWSER_REVIEWER, name: name.trim() };
    if (intent.kind === 'comment') {
      onSend({ kind: 'comment', text, ...(to && { to }), ...(intent.replyTo && { replyTo: intent.replyTo.id }) }, author);
    } else if (intent.kind === 'request') {
      if (to) onSend({ kind: 'request', text, to, ...(due && { due }) }, author);
    } else {
      onSend({ kind: intent.kind, text, requestId: intent.requestId }, author);
    }
  };
  const label = kind === 'request' ? 'Reviewer' : 'Mention (optional)';
  return (
    <form aria-label={title} className="flex flex-col gap-3 border-t pt-3" onSubmit={send}>
      {intent.kind === 'comment' && intent.replyTo && <p>Reply to {intent.replyTo.author.name}</p>}
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{prompt}</Label>
        <Textarea id={id} autoFocus required disabled={busy} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
      </div>
      <div className="grid gap-3 @sm:grid-cols-2">
        {!viewer && <div className="grid gap-1.5">
          <Label htmlFor={id + '-author'}>Recorded by (local)</Label>
          <Input id={id + '-author'} required disabled={busy} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </div>}
        {showPicker && <div className="grid min-w-0 gap-1.5">
          <Label htmlFor={id + '-person'}>{label}</Label>
          {viewer ? (
            <Select value={target} disabled={busy || !people.length} onValueChange={setTarget}>
              <SelectTrigger id={id + '-person'}>
                <SelectValue placeholder={unavailable ? 'Team unavailable' : people.length ? 'Choose a teammate' : 'No other reviewers'} />
              </SelectTrigger>
              <SelectContent>
                {people.map(({ id, name }) => <SelectItem value={id} key={id}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : <Input id={id + '-person'} disabled={busy} required={kind === 'request'} maxLength={120}
            value={target} onChange={(e) => setTarget(e.target.value)} />}
          {viewer && target && kind === 'comment' && <Button type="button" size="sm" variant="ghost"
            onClick={() => setTarget('')} disabled={busy}>Clear mention</Button>}
        </div>}
        {kind === 'request' && <div className="grid min-w-0 gap-1.5">
          <Label htmlFor={id + '-due'}>Due date (optional)</Label>
          <Input id={id + '-due'} type="date" disabled={busy} value={due} onChange={(e) => setDue(e.target.value)} />
          {due && !hasLikelyYear(due) && <p role="alert">Check the year.</p>}
        </div>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || !valid}>{submit}</Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
