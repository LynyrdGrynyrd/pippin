'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useStore } from '@/composition/store';
import { LAUNCH_REFERENCE_TEXT as text } from '@/modules/financials/model';
import { isProductProject } from '@/modules/projects/model';
import { TermText } from '@/shared/components/Term';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { formatDate, formatPercent } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { Label } from '@/shared/ui/label';

export function LaunchReferences() {
  const projects = useStore(s => s.prismProjects);
  const failed = useStore(s => s.loadFailures.includes('projects'));
  const [selected, setSelected] = useState('');
  const products = projects.filter(isProductProject);
  const saved = products.filter(p => p.financials.launchReference);
  const project = products.find(p => p.id === selected) ?? saved[0] ?? products[0];
  if (failed || !project) return null;
  const reference = project.financials.launchReference;

  return (
    <section aria-labelledby="launch-odds" className="min-w-0 rounded-xl border bg-card p-4 text-sm sm:p-5">
      <SectionHeader id="launch-odds" title="Launch odds" />
      <div className="grid items-start gap-4 md:grid-cols-2">
        <div className="grid min-w-0 gap-3">
          <Label htmlFor="launch-project">Product name</Label>
          <select id="launch-project" value={project.id} onChange={e => setSelected(e.target.value)}
            className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 text-base md:text-sm">
            {products.map(p => <option key={p.id} value={p.id}>{p.name}{p.financials.launchReference && ' · Saved'}</option>)}
          </select>
          <p className="text-muted-foreground">{saved.length} of {products.length} product {products.length === 1 ? 'project' : 'projects'} with saved estimates</p>
          <Button asChild variant="outline" className="justify-self-start">
            <Link href={`/pipeline/${encodeURIComponent(project.id)}/financials`}>Open financials</Link>
          </Button>
        </div>
        <div className="grid min-w-0 gap-2 border-t pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-5" aria-live="polite" aria-atomic="true">
          <h3 className="font-semibold wrap-anywhere">{project.name}</h3>
          {reference ? (
            <>
              <p><strong className="text-2xl tabular-nums">{formatPercent(reference.launch * 100, 0)}</strong> {text.launch}</p>
              <p><strong className="text-2xl tabular-nums">{formatPercent(reference.survival * 100, 0)}</strong> {text.survival}</p>
              <p className="text-muted-foreground [overflow-wrap:anywhere]">Saved {formatDate(reference.at)} · Model {reference.version}</p>
            </>
          ) : (
            <p>No estimate saved. Open <strong>{text.title}</strong> in Financials to add one.</p>
          )}
          <p>{text.caveat} <TermText>These estimates never change Pc, ECV or funding rank.</TermText></p>
          <Link href="/methodology/launch-odds" className="w-fit underline underline-offset-2 hover:text-primary">{text.accuracy}</Link>
        </div>
      </div>
    </section>
  );
}
