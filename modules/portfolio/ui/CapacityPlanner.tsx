'use client';

import { lazy, Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Pencil, Plus, UserPlus } from 'lucide-react';
import { useStore } from '@/composition/store';
import { isActiveProject } from '@/modules/projects/model';
import { allows } from '@/platform/auth/permissions';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { STATUS_TONE } from '@/shared/components/status-tone';
import { formatDate } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';
import { lastDay, staffingSchedule, type CapacityPlan } from '@/modules/portfolio/model/capacity';
import type { PortfolioView } from '@/modules/portfolio/model/prism-portfolio';
import type { CapacityEdit } from './CapacityEditor';

const CapacityEditor = lazy(() => import('./CapacityEditor'));
const EMPTY: CapacityPlan = { people: [], assignments: [] };
const WEEKS_PER_PAGE = 4;
type Schedule = ReturnType<typeof staffingSchedule>;

function StaffingClashes({ clashes }: Pick<Schedule, 'clashes'>) {
  const [position, setPosition] = useState(0);
  const index = Math.min(position, clashes.length - 1);
  const clash = clashes[index];
  return (
    <section aria-labelledby="clashes">
      <SectionHeader title="Staffing clashes" id="clashes" />
      {clash ? (
        <div className={`flex flex-wrap items-start justify-between gap-4 rounded-lg border p-4 ${STATUS_TONE.warning.callout}`}>
          <div className="flex min-w-0 flex-col gap-2" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="break-words">{clash.person.name}</strong>
              <StatusBadge tone="warning">{clash.short} h short</StatusBadge>
            </div>
            <p>Week of {formatDate(clash.monday)} · {clash.needed} h needed · {clash.person.availableHours} h available</p>
            <ul className="flex flex-col gap-1">
              {clash.assignments.map(({ assignment, project }) => (
                <li key={assignment.id} className="flex gap-3">
                  <span className="w-12 shrink-0 font-medium tabular-nums">{assignment.hours} h</span>
                  <Link className="break-words underline underline-offset-4" href={`/pipeline/${encodeURIComponent(assignment.projectId)}`}>{project?.name}</Link>
                </li>
              ))}
            </ul>
          </div>
          {clashes.length > 1 && (
            <div className="flex items-center gap-2">
              <Button size="icon" variant="outline" aria-label="Previous clash" disabled={index === 0} onClick={() => setPosition(index - 1)}><ChevronLeft /></Button>
              {index + 1} of {clashes.length}
              <Button size="icon" variant="outline" aria-label="Next clash" disabled={index + 1 === clashes.length} onClick={() => setPosition(index + 1)}><ChevronRight /></Button>
            </div>
          )}
        </div>
      ) : <StatusBadge tone="success">No staffing clashes</StatusBadge>}
    </section>
  );
}

function WeeklyHours({ weeks, people, edit }: Pick<Schedule, 'weeks'> & Pick<CapacityPlan, 'people'> & {
  edit: ((person: CapacityPlan['people'][number], trigger: HTMLElement) => void) | null;
}) {
  const [page, setPage] = useState(0);
  const last = Math.max(0, Math.ceil(weeks.length / WEEKS_PER_PAGE) - 1);
  const current = Math.min(page, last);
  const visible = weeks.slice(current * WEEKS_PER_PAGE, (current + 1) * WEEKS_PER_PAGE);
  return (
    <section aria-labelledby="weekly-hours" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <SectionHeader title="Weekly hours" id="weekly-hours" className="mb-0 flex-1" />
        {last > 0 && (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Earlier weeks</Button>
            <Button variant="outline" size="sm" disabled={current === last} onClick={() => setPage(current + 1)}>Later weeks</Button>
          </div>
        )}
      </div>
      <Table aria-label="Hours needed by week starting Monday" scrollLabel="Weekly hours by person" wrapperClassName="rounded-lg border bg-card">
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead scope="col">Person</TableHead>
            <TableHead scope="col" className="text-right">Available</TableHead>
            {visible.map(({ monday }) => <TableHead scope="col" key={monday} className="whitespace-nowrap text-right">{formatDate(monday)}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {people.map((person) => (
            <TableRow key={person.id} className="tabular-nums">
              <TableHead scope="row" className="min-w-48 py-2 text-foreground">
                <div className="flex items-center justify-between gap-2">
                  <div className="break-words">
                    {person.name}
                    {person.role && <span className="block text-xs font-normal text-muted-foreground">{person.role}</span>}
                  </div>
                  {edit && (
                    <Button size="icon" variant="ghost" className="shrink-0 print:hidden" aria-label={`Edit person ${person.name}`} onClick={(event) => edit(person, event.currentTarget)}>
                      <Pencil />
                    </Button>
                  )}
                </div>
              </TableHead>
              <TableCell className="whitespace-nowrap text-right font-medium">{person.availableHours} h</TableCell>
              {visible.map(({ monday, loads }) => {
                const load = loads.get(person.id);
                return (
                  <TableCell key={monday} className="whitespace-nowrap text-right">
                    {load?.short ? (
                      <StatusBadge tone="warning"><span className="sr-only">Over capacity, </span>{load.needed} h</StatusBadge>
                    ) : <span>{load?.needed ?? 0} h</span>}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

export function CapacityPlanner() {
  const portfolio = useStore((s) => s.prismPortfolio);
  const projects = useStore((s) => s.prismProjects);
  const canEdit = useStore((s) => allows(s.viewerRole, 'edit:portfolio-config'));
  const loaded = useStore((s) => s.isHydrated);
  const failed = useStore((s) => s.loadFailures.includes('projects') || s.loadFailures.includes('portfolio'));
  const plan = portfolio?.settings.capacityPlan ?? EMPTY;
  const { weeks, assignments, clashes } = useMemo(() => staffingSchedule(plan, projects), [plan, projects]);
  const [editor, setEditor] = useState<{ edit: CapacityEdit; base: PortfolioView | null; trigger: HTMLElement }>();
  const edit = (edit: CapacityEdit, trigger: HTMLElement) => setEditor({ edit, base: portfolio, trigger });
  if (!loaded) return <p role="status">Loading staffing…</p>;
  if (failed) return <p role="alert">Staffing is unavailable because the projects or portfolio could not be loaded.</p>;
  const hasPeople = plan.people.length > 0;
  const open = projects.filter(isActiveProject);
  const staffed = new Set(assignments.map(({ assignment }) => assignment.projectId));
  const unstaffed = open.filter((project) => !staffed.has(project.id));

  return (
    <div className="flex min-w-0 flex-col gap-6 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="tabular-nums">
          {plan.people.length} {plan.people.length === 1 ? 'person' : 'people'} · {open.length - unstaffed.length} of {open.length} open projects staffed
        </p>
        {canEdit && (
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant={hasPeople ? 'outline' : 'default'} onClick={(event) => edit({ kind: 'person' }, event.currentTarget)}><UserPlus />Add person</Button>
            {hasPeople && open.length > 0 && (
              <Button onClick={(event) => edit({ kind: 'assignment' }, event.currentTarget)}><Plus />Assign work</Button>
            )}
          </div>
        )}
      </div>
      {weeks.length > 0 && <StaffingClashes clashes={clashes} />}
      {hasPeople && <WeeklyHours weeks={weeks} people={plan.people} edit={canEdit ? (record, trigger) => edit({ kind: 'person', record }, trigger) : null} />}
      {assignments.length > 0 && (
        <section aria-labelledby="assignments">
          <SectionHeader title="Assignments" id="assignments" />
          <ul className="divide-y rounded-lg border bg-card">
            {assignments.map(({ person, project, assignment }) => (
              <li key={assignment.id} className="flex items-center justify-between gap-2 px-4 py-3">
                <div className="grid min-w-0 flex-1 items-center gap-1 break-words md:grid-cols-[2fr_1.2fr_2fr_auto] md:gap-4">
                  {project ? <Link className="font-medium underline underline-offset-4" href={`/pipeline/${encodeURIComponent(project.id)}`}>{project.name}</Link> : 'Deleted project'}
                  <span>{person.name}</span>
                  <span>{formatDate(assignment.monday)} – {formatDate(lastDay(assignment))}</span>
                  <span className="text-right tabular-nums">
                    {assignment.hours} h/week
                    {(!project || !isActiveProject(project)) && <StatusBadge tone="neutral">Released</StatusBadge>}
                  </span>
                </div>
                {canEdit && (
                  <Button size="icon" variant="ghost" className="shrink-0 print:hidden"
                    aria-label={`Edit assignment for ${person.name} on ${project?.name ?? 'deleted project'}`}
                    onClick={(event) => edit({ kind: 'assignment', record: assignment }, event.currentTarget)}>
                    <Pencil />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {unstaffed.length > 0 && (
        <section aria-labelledby="unstaffed">
          <SectionHeader title="Projects without assignments" id="unstaffed" />
          <ul className="grid gap-3 sm:grid-cols-2">
            {unstaffed.map((project) => (
              <li key={project.id}><Link className="break-words underline underline-offset-4" href={`/pipeline/${encodeURIComponent(project.id)}`}>{project.name}</Link></li>
            ))}
          </ul>
        </section>
      )}
      {open.length === 0 && <p>No open projects to staff. <Link href="/pipeline" className="underline underline-offset-4">Open the pipeline</Link></p>}
      {editor && canEdit && <Suspense fallback={<p role="status">Opening editor…</p>}>
        <CapacityEditor {...editor} projects={projects} close={() => setEditor(undefined)} />
      </Suspense>}
    </div>
  );
}
