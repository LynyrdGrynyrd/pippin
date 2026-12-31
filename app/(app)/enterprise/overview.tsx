'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useStore } from '@/composition/store';
import { useGateAgenda } from '@/modules/gates/ui/use-gate-monitor';
import { staffingSchedule } from '@/modules/portfolio/model';
import { ReviewAgenda } from '@/modules/portfolio/ui/ReviewAgenda';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { formatDate, NO_VALUE } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';

export function EnterpriseOverview() {
  const projects = useStore(s => s.prismProjects);
  const plan = useStore(s => s.prismPortfolio?.settings.capacityPlan);
  const { flagged, ready, unavailable } = useGateAgenda(projects, false);
  const schedule = plan && staffingSchedule(plan, projects);
  const clash = schedule?.clashes[0];

  return (
    <div className="grid min-w-0 gap-4 text-sm xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] print:block">
      <section aria-labelledby="staffing" className="flex min-w-0 flex-col items-start rounded-xl border bg-card p-4 wrap-anywhere sm:p-5">
        <SectionHeader id="staffing" title="Staffing" className="w-full" />
        {clash ? (
          <>
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <strong className="text-lg font-semibold">{clash.person.name}</strong>
              <StatusBadge tone="warning">{clash.short} h short</StatusBadge>
            </div>
            <p className="mt-1 text-muted-foreground">Week of {formatDate(clash.monday)}</p>
            <p className="mt-2 tabular-nums">{clash.needed} h assigned · {clash.person.availableHours} h available</p>
            <ul className="my-3 w-full divide-y border-t">
              {clash.assignments.slice(0, 3).map(({ assignment, project }) => (
                <li key={assignment.id} className="flex justify-between gap-3 py-2">
                  <span>{project?.name || NO_VALUE}</span>
                  <span className="shrink-0 font-medium tabular-nums">{assignment.hours} h</span>
                </li>
              ))}
              {clash.assignments.length > 3 && <li className="pt-2">+{clash.assignments.length - 3} more</li>}
            </ul>
          </>
        ) : (
          <div className="mb-4">
            {schedule?.weeks.length ? <StatusBadge tone="success">No staffing clashes</StatusBadge>
              : <p>{plan?.assignments.length ? 'No assignments on open projects' : 'No assignments yet'}</p>}
          </div>
        )}
        <Button asChild variant="outline" className="mt-auto"><Link href="/capacity">Plan capacity <ArrowRight aria-hidden /></Link></Button>
      </section>
      <div className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
        {ready && flagged.length ? <ReviewAgenda entries={flagged} /> : (
          <>
            <SectionHeader title="Gate agenda" />
            {!ready ? <p role="status">{unavailable ? 'Gate agenda unavailable until gate reviews load.' : 'Loading gate reviews…'}</p>
              : <p>{projects.length ? 'No projects flagged for review' : 'No projects yet'}</p>}
          </>
        )}
      </div>
    </div>
  );
}
