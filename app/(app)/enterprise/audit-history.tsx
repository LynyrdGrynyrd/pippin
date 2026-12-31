'use client';

import { useMemo, useState } from 'react';
import { useStore } from '@/composition/store';
import type { AuditPage } from '@/db/audit-history';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { SectionHeader } from '@/shared/components/SectionHeader';

export function AuditHistory() {
  const role = useStore((s) => s.viewerRole);
  return role === 'director' ? <DirectorHistory /> : null;
}

function DirectorHistory() {
  const projects = useStore((s) => s.prismProjects);
  const byName = useMemo(() => projects.toSorted((a, b) => a.name.localeCompare(b.name)), [projects]);
  const names = useMemo(() => new Map(projects.map(({ id, name }) => [id, name])), [projects]);
  const [page, setPage] = useState<AuditPage>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [record, setRecord] = useState('');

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
    } catch {
      setFailed(true);
      setPage(undefined);
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="history" className="rounded-xl border bg-card p-5">
      <SectionHeader title="Audit history" id="history" />
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); if (!pending) void read(); }}>
        <div className="grid min-w-0 flex-[2_1_16rem] gap-2">
          <Label htmlFor="audit-project">Project</Label>
          <select id="audit-project" className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 text-base md:text-sm"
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
          <Input id="audit-record" placeholder="All records" maxLength={256} disabled={pending} value={record}
            onChange={(event) => filterBy(event.target.value)} />
        </div>
        <Button type="submit" variant="outline" disabled={pending}>{pending ? 'Loading…' : page ? 'Latest changes' : 'View changes'}</Button>
        {page?.next && <Button type="button" variant="outline" disabled={pending} onClick={() => read(page.next!)}>Older changes</Button>}
        {record && <Button type="button" variant="ghost" disabled={pending} onClick={() => filterBy('')}>Clear filter</Button>}
      </form>
      {failed && <p role="alert">Could not load the audit history. Check your access and try again.</p>}
      {page?.entries.length === 0 && <p>No changes recorded.</p>}
      <ol className="divide-y text-sm">
        {page?.entries.map(({ id, at, name, actor, entity, action, fields, recordId }) => (
          <li key={id} className="grid gap-2 py-3 wrap-anywhere md:grid-cols-[12rem_1fr_2fr]">
            <time dateTime={new Date(at).toISOString()}>{new Date(at).toLocaleString()}</time>
            <span>{name ? `${name} (${actor})` : actor}</span>
            <div>
              {entity === 'projects' && names.has(recordId) && <p className="font-semibold">{names.get(recordId)}</p>}
              {entity === 'session' && action === 'create' && <p className="font-semibold">Signed in</p>}
              {entity === 'session' && action === 'delete' && <p className="font-semibold">Session ended</p>}
              <strong>{action} · {entity}</strong> · {recordId}
              {fields && <p className="text-muted-foreground">{fields.split(',').join(', ')}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
