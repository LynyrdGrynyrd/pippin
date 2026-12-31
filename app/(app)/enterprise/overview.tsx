'use client';

import Link from 'next/link';
import { ArrowRight, CalendarRange, Files, Presentation } from 'lucide-react';
import { useStore } from '@/composition/store';
import { staffingSchedule } from '@/modules/portfolio/model';
import { formatDate } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { isAuthEnabled } from '@/platform/runtime/auth-flag';

export function EnterpriseOverview() {
  const projects = useStore((s) => s.prismProjects);
  const plan = useStore((s) => s.prismPortfolio?.settings.capacityPlan);
  const failed = useStore((s) => s.loadFailures.length > 0);
  if (failed) return <p role="alert">Reload the portfolio before planning or importing.</p>;
  const clash = plan && staffingSchedule(plan, projects).clashes[0];
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="flex flex-col items-start gap-3 rounded-xl bg-primary p-5 text-primary-foreground">
        <CalendarRange aria-hidden="true" />
        <p className="text-lg font-semibold">{clash ? `${clash.person.name} needs ${clash.short} more hours` : 'Staffing plan'}</p>
        <p className="mb-2 text-sm">{clash
          ? `Week of ${formatDate(clash.monday)} · ${clash.needed} h assigned across ${clash.assignments.length} assignments, ${clash.person.availableHours} h available.`
          : 'Assign people to projects and compare their weekly workload with available hours.'}</p>
        <Button asChild variant="secondary" className="mt-auto"><Link href="/capacity">Plan capacity <ArrowRight aria-hidden /></Link></Button>
      </div>
      <div className="flex flex-col items-start gap-3 rounded-xl border bg-card p-5">
        <Files aria-hidden="true" className="text-primary" />
        <p className="text-lg font-semibold">Trace a project estimate</p>
        <p className="mb-2 text-sm">Try fictional files for Harbor Weave. Compare the spreadsheet with the meeting minutes and choose which estimate to import.</p>
        <Button asChild variant="outline" className="mt-auto"><Link href="/migration">Review sources <ArrowRight aria-hidden /></Link></Button>
      </div>
      <div className="flex flex-col items-start gap-3 rounded-xl border bg-card p-5">
        <Presentation aria-hidden="true" className="text-primary" />
        <p className="text-lg font-semibold">Prepare a gate meeting</p>
        <p className="mb-2 text-sm">Review funding requests, risks and decisions across {projects.length} {projects.length === 1 ? 'project' : 'projects'}.</p>
        <Button asChild variant="outline" className="mt-auto"><Link href="/portfolio/review">Open review <ArrowRight aria-hidden /></Link></Button>
      </div>
      {!isAuthEnabled() && (
        <p className="text-sm text-muted-foreground lg:col-span-3">Use fictional data only for this pilot. Edits stay in this browser. Company sign-in and audit history require team mode.</p>
      )}
    </div>
  );
}
