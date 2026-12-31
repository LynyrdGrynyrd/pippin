'use client';

import { useState } from 'react';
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
  const [page, setPage] = useState<AuditPage>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [record, setRecord] = useState('');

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
        <div className="grid gap-2">
          <Label htmlFor="audit-record">Record ID</Label>
          <Input id="audit-record" placeholder="All records" maxLength={256} disabled={pending} value={record}
            onChange={(event) => { setRecord(event.target.value); setPage(undefined); setFailed(false); }} />
        </div>
        <Button type="submit" variant="outline" disabled={pending}>{pending ? 'Loading…' : page ? 'Latest changes' : 'View changes'}</Button>
        {page?.next && <Button type="button" variant="outline" disabled={pending} onClick={() => read(page.next!)}>Older changes</Button>}
      </form>
      {failed && <p role="alert">Could not load the audit history. Check your access and try again.</p>}
      {page?.entries.length === 0 && <p>No changes recorded.</p>}
      <ol className="divide-y text-sm">
        {page?.entries.map(({ id, at, name, actor, entity, action, fields, recordId }) => (
          <li key={id} className="grid gap-2 py-3 wrap-anywhere md:grid-cols-[12rem_1fr_2fr]">
            <time dateTime={new Date(at).toISOString()}>{new Date(at).toLocaleString()}</time>
            <span>{name ? `${name} (${actor})` : actor}</span>
            <div>
              <strong>{action} · {entity}</strong> · {recordId}
              {fields && <p className="text-muted-foreground">{fields.split(',').join(', ')}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
