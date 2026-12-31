'use client';

import { useState } from 'react';
import { useStore } from '@/composition/store';
import { isActiveProject, type PrismProject } from '@/modules/projects/model';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { formatCurrencyShort, NO_VALUE } from '@/shared/lib/format-utils';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { staffingSchedule } from '@/modules/portfolio/model/capacity';
import { generatePortfolioKpis } from '@/modules/portfolio/model/portfolio-analytics';
import { ecvCoverage, ecvWarnings } from './PortfolioKpiCards';

function Totals({ projects, label, highlight = false }: { projects: PrismProject[]; label: string; highlight?: boolean }) {
  const plan = useStore((s) => s.prismPortfolio?.settings.capacityPlan);
  const kpis = generatePortfolioKpis(projects, []);
  const conflicts = plan?.assignments.length ? staffingSchedule(plan, projects).clashes.length : null;
  return (
    <section aria-label={label} className={cn('space-y-2 rounded-lg border bg-card p-4', highlight && 'border-primary/50 bg-primary/5')}>
      <h3 className="text-lg font-semibold">{label}</h3>
      <p className="flex flex-wrap items-baseline gap-2">
        <span className="text-3xl font-semibold tabular-nums">
          {kpis.valuedProjects ? formatCurrencyShort(kpis.totalPipelineValue) : NO_VALUE}
        </span>
        <span className="text-sm text-muted-foreground">Pipeline ECV</span>
      </p>
      <p className="font-medium tabular-nums">
        {kpis.activeProjects} open {kpis.activeProjects === 1 ? 'project' : 'projects'} · {conflicts === null
          ? 'No staffing assignments' : conflicts + (conflicts === 1 ? ' staffing clash' : ' staffing clashes')}
      </p>
      <p className="text-sm text-muted-foreground">{ecvCoverage(kpis)}{ecvWarnings(kpis)}</p>
    </section>
  );
}

/** Removing a project from this calculation has no effect on its gate, assignments or funding. */
export function MeetingComparison({ projects, excluded, onChange }: {
  projects: PrismProject[];
  excluded: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const [query, setQuery] = useState('');
  const open = projects.filter(isActiveProject);
  const remaining = open.filter((project) => !excluded.has(project.id));
  const selected = open.filter((project) => excluded.has(project.id));
  const visible = open.filter((project) => [project.name, project.lead].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="grid grid-cols-1 gap-4">
      <div>
        <SectionHeader title="What if we exclude these projects?" />
        <p className="text-sm">Select projects to exclude their value and bookings from the comparison. No changes are saved. Each staffing clash counts one person over capacity for one week.</p>
      </div>
      <div aria-live="polite" aria-atomic="true" className="grid grid-cols-1 gap-3 @min-[36rem]:grid-cols-2 print:grid-cols-2">
        <Totals label="Current portfolio" projects={open} />
        <Totals label="Without selection" projects={remaining} highlight />
      </div>
      {selected.length > 0 && (
        <p className="text-sm wrap-anywhere"><strong>Excluded ({selected.length})</strong> · {selected.map((p) => p.name).join(', ')}</p>
      )}
      {open.length > 0 && (
        <div className="space-y-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Input type="search" className="max-w-sm" placeholder="Search by project or lead" aria-label="Search open projects" value={query} onChange={(e) => setQuery(e.target.value)} />
            <Button variant="outline" className="h-auto min-h-10 whitespace-normal" disabled={!excluded.size} onClick={() => onChange(new Set())}>Clear selection</Button>
          </div>
          {!visible.length && <p role="status">No matching projects.</p>}
          <div className="grid grid-cols-1 gap-2 @min-[48rem]:grid-cols-2">
            {visible.map((project) => (
              <label key={project.id} className="flex cursor-pointer items-center gap-3 rounded-lg border bg-card p-3 text-sm wrap-anywhere hover:bg-muted has-checked:border-primary has-checked:bg-primary/5">
                <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={excluded.has(project.id)}
                  onChange={(event) => {
                    const next = new Set(excluded);
                    if (event.target.checked) next.add(project.id);
                    else next.delete(project.id);
                    onChange(next);
                  }} />
                <span className="font-medium">{project.name}</span>
                <span className="ml-auto text-muted-foreground">{project.lead || NO_VALUE}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
