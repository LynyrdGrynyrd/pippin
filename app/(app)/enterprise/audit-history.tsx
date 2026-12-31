'use client';

import { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, History, LogIn, LogOut, Pencil, Plus, Trash2 } from 'lucide-react';
import { useStore } from '@/composition/store';
import type { AuditPage } from '@/db/audit-history';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { SectionHeader } from '@/shared/components/SectionHeader';

type AuditEvent = AuditPage['entries'][number];

const subjects: Record<string, string> = {
  account: 'Account', apiTokens: 'API token', gateReviews: 'Gate review', ideas: 'Idea',
  inviteTokens: 'Invitation', keyResults: 'Key result', objectives: 'Objective', passkey: 'Passkey',
  portfolioSnapshots: 'Portfolio snapshot', portfolios: 'Portfolio', postLaunchReviews: 'Post-launch review',
  projects: 'Project', scenarioProjects: 'Scenario project', scenarios: 'Scenario', scorecardRaters: 'Scorecard rater',
  scorecardScores: 'Scorecard score', scorecards: 'Scorecard', session: 'Session', settings: 'Settings',
  twoFactor: 'Two-factor authentication', user: 'User',
};

const timestamp = new Intl.DateTimeFormat(undefined, {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short',
});

function eventLabel({ action, entity, fields }: AuditEvent) {
  if (entity === 'session' && action === 'create') return { Icon: LogIn, title: 'Signed in' };
  if (entity === 'session' && action === 'delete') return { Icon: LogOut, title: 'Session ended' };
  const subject = subjects[entity] ?? entity;
  if (action === 'create') return { Icon: Plus, title: subject + ' created' };
  if (action === 'delete') return { Icon: Trash2, title: subject + ' deleted' };
  if (action !== 'update') return { Icon: History, title: action + ' · ' + entity };
  if (entity === 'projects' && (fields === 'lead' || fields === 'financials')) {
    return { Icon: Pencil, title: 'Project ' + fields + ' updated' };
  }
  const changes = fields.split(',');
  const detail = changes.length > 1 ? changes.length + ' fields' : fields.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return { Icon: Pencil, title: subject + ' updated', detail };
}

function EventRow({ entry, project }: { entry: AuditEvent; project: string | undefined }) {
  const { at, name, actor, entity, action, fields, recordId } = entry;
  const { title, Icon, detail } = eventLabel(entry);
  const iso = new Date(at).toISOString();
  return (
    <li className="wrap-anywhere">
      <details className="group">
        <summary className="grid cursor-pointer list-none grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-0.5 rounded-md px-1 py-3 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring lg:grid-cols-[auto_2fr_1fr_16rem_auto] [&::-webkit-details-marker]:hidden">
          <Icon className="row-span-2 size-4 text-primary lg:row-span-1" aria-hidden />
          <span>
            <strong className="font-semibold">{title}</strong>
            {detail && <span className="text-muted-foreground"> · {detail}</span>}
            {entity === 'projects' && <span className="block">{project ?? recordId}</span>}
          </span>
          <span className="col-start-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 lg:contents">
            <span>{name || actor}</span>
            <time className="text-xs text-muted-foreground tabular-nums lg:text-right" dateTime={iso}>
              {timestamp.format(at)}
            </time>
          </span>
          <ChevronDown className="col-start-3 row-span-2 row-start-1 size-4 text-muted-foreground group-open:rotate-180 lg:col-start-auto lg:row-span-1 lg:row-start-auto" aria-hidden />
        </summary>
        <dl className="mb-3 grid gap-x-4 gap-y-1 rounded-md bg-muted p-3 text-xs sm:grid-cols-[auto_1fr]">
          <dt className="font-semibold">Action, type and record ID</dt>
          <dd><strong>{action} · {entity}</strong> · {recordId}</dd>
          <dt className="font-semibold">Actor</dt>
          <dd>{name ? `${name} (${actor})` : actor}</dd>
          {fields && <><dt className="font-semibold">Changed fields</dt><dd>{fields.split(',').join(', ')}</dd></>}
          <dt className="font-semibold">Time (UTC)</dt>
          <dd>{iso}</dd>
        </dl>
      </details>
    </li>
  );
}

export function AuditHistory() {
  const role = useStore((s) => s.viewerRole);
  return role === 'director' ? <DirectorHistory /> : null;
}

function DirectorHistory() {
  const projects = useStore((s) => s.prismProjects);
  const byName = useMemo(() => projects.toSorted((a, b) => a.name.localeCompare(b.name)), [projects]);
  const names = useMemo(() => new Map(projects.map(({ id, name }) => [id, name])), [projects]);
  const [page, setPage] = useState<AuditPage>();
  const [earlier, setEarlier] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [record, setRecord] = useState('');
  const picker = useRef<HTMLSelectElement>(null);
  const submit = useRef<HTMLButtonElement>(null);

  function filterBy(value: string) {
    setRecord(value);
    setPage(undefined);
    setFailed(false);
  }

  async function read(before?: number) {
    setPending(true);
    setFailed(false);
    try {
      const params = new URLSearchParams();
      if (record.trim()) params.set('record', record.trim());
      if (before) params.set('before', String(before));
      const response = await fetch('/api/dal/audit' + (params.size ? '?' + params : ''), { cache: 'no-store' });
      if (!response.ok) throw new Error('Audit history unavailable');
      setPage(await response.json());
      setEarlier(before !== undefined);
    } catch {
      setFailed(true);
      setPage(undefined);
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="history" className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SectionHeader title="Audit history" id="history" className="mb-0 flex-1" />
        {page && <Button type="button" variant="ghost" size="sm" className="print:hidden" disabled={pending}
          onClick={() => { setPage(undefined); submit.current?.focus(); }}>
          <ChevronUp aria-hidden /> Hide changes
        </Button>}
      </div>
      <form className="flex flex-wrap items-end gap-2 print:hidden" onSubmit={(event) => { event.preventDefault(); if (!pending) void read(); }}>
        <div className="grid min-w-0 flex-[2_1_16rem] gap-2">
          <Label htmlFor="audit-project">Project</Label>
          <select ref={picker} id="audit-project" className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 text-base focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
            disabled={pending} value={record.trim()} onChange={(event) => filterBy(event.target.value)}>
            <option value="">All records</option>
            {record.trim() && !names.has(record.trim()) && <option value={record.trim()} disabled>Other record</option>}
            {byName.map(({ id, name }, index) => (
              <option key={id} value={id}>
                {name}{(byName[index - 1]?.name === name || byName[index + 1]?.name === name) && ' · ' + id}
              </option>
            ))}
          </select>
        </div>
        <div className="grid min-w-0 flex-[1_1_14rem] gap-2">
          <Label htmlFor="audit-record">Record ID</Label>
          <Input id="audit-record" autoComplete="off" maxLength={256} disabled={pending} value={record}
            onChange={(event) => filterBy(event.target.value)} />
        </div>
        <Button ref={submit} type="submit" className="grow sm:grow-0" disabled={pending}>
          <History aria-hidden /> {pending ? 'Loading…' : page ? 'Latest changes' : 'View changes'}
        </Button>
        {record && <Button type="button" variant="ghost" disabled={pending}
          onClick={() => { filterBy(''); picker.current?.focus(); }}>Clear filter</Button>}
      </form>
      {failed && <p role="alert" className="mt-4 text-sm">Could not load the audit history. Check your access and try again.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p role="status" className="text-muted-foreground not-empty:my-3">
          {pending ? 'Loading changes…' : page && (page.entries.length === 0 ? 'No changes recorded.' :
            `${page.entries.length}${earlier ? ' earlier' : ''} event${page.entries.length === 1 ? '' : 's'}`)}
        </p>
        {page?.next && <Button type="button" variant="outline" size="sm" className="print:hidden" disabled={pending} onClick={() => read(page.next!)}>Older changes</Button>}
      </div>
      {page && page.entries.length > 0 && (
        <ol className="divide-y border-t text-sm" aria-busy={pending}>
          {page.entries.map((entry) => <EventRow key={entry.id} entry={entry} project={names.get(entry.recordId)} />)}
        </ol>
      )}
    </section>
  );
}
