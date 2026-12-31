'use client';

import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Pencil, Plus, UserPlus } from 'lucide-react';
import { useStore } from '@/composition/store';
import { isActiveProject } from '@/modules/projects/model';
import { allows } from '@/platform/auth/permissions';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { STATUS_TONE } from '@/shared/components/status-tone';
import { useIsMobile } from '@/shared/hooks/use-mobile';
import { formatDate, todayIso } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';
import { lastDay, mondayOf, staffingSchedule, type Assignment, type CapacityPlan } from '@/modules/portfolio/model/capacity';
import type { PortfolioView } from '@/modules/portfolio/model/prism-portfolio';
import type { CapacityEdit } from './CapacityEditor';

const CapacityEditor = lazy(() => import('./CapacityEditor'));
const EMPTY: CapacityPlan = { people: [], assignments: [] };
const WEEKS_PER_PAGE = 4;
const pager = 'grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-center tabular-nums print:hidden @max-[11rem]:gap-1';
const hoursCell = 'whitespace-nowrap text-right @max-[17rem]:flex @max-[17rem]:flex-wrap @max-[17rem]:justify-between @max-[17rem]:gap-1 @max-[17rem]:p-2 @max-[14rem]:flex-col @max-[14rem]:items-start';
type Schedule = ReturnType<typeof staffingSchedule>;

function StaffingClashes({ clashes, adjust }: Pick<Schedule, 'clashes'> & {
  adjust: ((assignment: Assignment, trigger: HTMLElement) => void) | null;
}) {
  // Open on the clash the dashboard names. Previous still reaches every earlier week.
  const [position, setPosition] = useState(() => {
    const week = mondayOf(todayIso());
    return Math.max(0, clashes.findIndex((entry) => entry.monday >= week));
  });
  const index = Math.min(position, clashes.length - 1);
  const clash = clashes[index];
  return (
    <section id="staffing-clashes" aria-labelledby="clashes" tabIndex={-1} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <SectionHeader title="Staffing clashes" id="clashes" className="mb-0 flex-1" />
        {clashes.length > 1 && (
          <div className={pager}>
            <Button size="icon" variant="outline" aria-label="Previous clash" disabled={index === 0} onClick={() => setPosition(index - 1)}><ChevronLeft /></Button>
            <span>{index + 1} of {clashes.length}</span>
            <Button size="icon" variant="outline" aria-label="Next clash" disabled={index + 1 === clashes.length} onClick={() => setPosition(index + 1)}><ChevronRight /></Button>
          </div>
        )}
      </div>
      <div aria-live="polite">
        {clash ? (
          <div className="rounded-lg border bg-card">
            <div className={`flex flex-wrap items-center justify-between gap-2 rounded-t-lg border-b px-4 py-3 ${STATUS_TONE.warning.callout}`}>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <strong className="break-words">{clash.person.name}</strong>
                <StatusBadge tone="warning">{clash.short} h short</StatusBadge>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                <span>Week of {formatDate(clash.monday)}</span>
                <span>{clash.needed} h needed · {clash.person.availableHours} h available</span>
              </div>
            </div>
            <ul className="divide-y">
              {clash.assignments.map(({ assignment, project }) => (
                <li key={assignment.id} className="flex items-center gap-3 px-4 py-2 @max-[15rem]:flex-col @max-[15rem]:items-start @max-[15rem]:px-2">
                  <div className="flex min-w-0 flex-1 flex-col gap-1 @min-[36rem]:flex-row @min-[36rem]:items-center @min-[36rem]:justify-between @min-[36rem]:gap-3">
                    <Link className="break-words font-medium underline underline-offset-4" href={`/pipeline/${encodeURIComponent(assignment.projectId)}`}>{project?.name}</Link>
                    <span className="shrink-0 tabular-nums">{assignment.hours} h/week</span>
                  </div>
                  {adjust && (
                    <Button variant="outline" size="sm" className="shrink-0 print:hidden"
                      aria-label={`Adjust ${clash.person.name} on ${project?.name}`}
                      onClick={(event) => adjust(assignment, event.currentTarget)}>
                      <Pencil />Adjust
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : <StatusBadge tone="success">No staffing clashes</StatusBadge>}
      </div>
    </section>
  );
}

function WeeklyHours({ weeks, people, edit }: Pick<Schedule, 'weeks'> & Pick<CapacityPlan, 'people'> & {
  edit: ((person: CapacityPlan['people'][number], trigger: HTMLElement) => void) | null;
}) {
  const mobile = useIsMobile();
  const pageSize = mobile ? 1 : WEEKS_PER_PAGE;
  const [firstWeek, setFirstWeek] = useState(0);
  const last = Math.max(0, Math.ceil(weeks.length / pageSize) - 1);
  const current = Math.min(Math.floor(firstWeek / pageSize), last);
  const visible = weeks.slice(current * pageSize, (current + 1) * pageSize);
  return (
    <section aria-labelledby="weekly-hours" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <SectionHeader title="Weekly hours" id="weekly-hours" className="mb-0 flex-1" />
        {last > 0 && (
          <div className={pager}>
            <Button variant="outline" size={mobile ? 'icon' : 'sm'} aria-label={mobile ? 'Previous week' : 'Earlier weeks'}
              disabled={current === 0} onClick={() => setFirstWeek((current - 1) * pageSize)}>
              <ChevronLeft />{!mobile && <span className="@max-[17rem]:sr-only">Earlier weeks</span>}
            </Button>
            <span>{current + 1} of {last + 1}</span>
            <Button variant="outline" size={mobile ? 'icon' : 'sm'} aria-label={mobile ? 'Next week' : 'Later weeks'}
              disabled={current === last} onClick={() => setFirstWeek((current + 1) * pageSize)}>
              {!mobile && <span className="@max-[17rem]:sr-only">Later weeks</span>}<ChevronRight />
            </Button>
          </div>
        )}
      </div>
      <Table className="max-md:table-fixed @max-[17rem]:grid @max-[17rem]:grid-cols-1" aria-label="Hours needed by week starting Monday" scrollLabel="Weekly hours by person" wrapperClassName="rounded-lg border bg-card">
        <TableHeader className="@max-[17rem]:sr-only">
          <TableRow className="bg-muted/50">
            <TableHead scope="col">Person</TableHead>
            {!mobile && <TableHead scope="col" className="text-right">Available</TableHead>}
            {visible.map(({ monday }) => <TableHead scope="col" key={monday} className="text-right max-md:w-32 md:whitespace-nowrap" aria-live="polite">{formatDate(monday)}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody className="@max-[17rem]:grid @max-[17rem]:grid-cols-1">
          {people.map((person) => (
            <TableRow key={person.id} className="tabular-nums @max-[17rem]:grid @max-[17rem]:grid-cols-1 @max-[17rem]:py-2">
              <TableHead scope="row" className="py-2 text-foreground md:min-w-48 @max-[17rem]:h-auto @max-[17rem]:min-w-0 @max-[17rem]:px-2">
                <div className="flex items-center justify-between gap-2 @max-[17rem]:flex-wrap">
                  <div className="min-w-0 wrap-anywhere">
                    {person.name}
                    {person.role && <span className="block text-xs font-normal text-muted-foreground">{person.role}</span>}
                    {mobile && <span className="block font-normal">{person.availableHours} h available</span>}
                  </div>
                  {edit && (
                    <Button size="icon" variant="ghost" className="shrink-0 print:hidden" aria-label={`Edit person ${person.name}`} onClick={(event) => edit(person, event.currentTarget)}>
                      <Pencil />
                    </Button>
                  )}
                </div>
              </TableHead>
              {!mobile && (
                <TableCell className={hoursCell + ' font-medium'}>
                  <span aria-hidden="true" className="hidden @max-[17rem]:block">Available</span>
                  <span>{person.availableHours} h</span>
                </TableCell>
              )}
              {visible.map(({ monday, loads }) => {
                const load = loads.get(person.id);
                return (
                  <TableCell key={monday} className={hoursCell}>
                    <span aria-hidden="true" className="hidden @max-[17rem]:block">{formatDate(monday)}</span>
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
  const planner = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<{ edit: CapacityEdit; base: PortfolioView | null; trigger: HTMLElement }>();
  const edit = (edit: CapacityEdit, trigger: HTMLElement) => setEditor({ edit, base: portfolio, trigger });
  if (!loaded) return <p role="status">Loading staffing…</p>;
  if (failed) return <p role="alert">Staffing is unavailable because the projects or portfolio could not be loaded.</p>;
  const hasPeople = plan.people.length > 0;
  const open = projects.filter(isActiveProject);
  const staffed = new Set(assignments.map(({ assignment }) => assignment.projectId));
  const unstaffed = open.filter((project) => !staffed.has(project.id));

  return (
    <div ref={planner} tabIndex={-1} className="@container flex min-w-0 flex-col gap-6 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="tabular-nums">
          {plan.people.length} {plan.people.length === 1 ? 'person' : 'people'} · {open.length - unstaffed.length} of {open.length} open projects staffed
        </p>
        {canEdit && (
          <div className="flex min-w-0 flex-wrap gap-2 print:hidden @max-[11rem]:[&>button]:w-full @max-[11rem]:[&>button]:px-1">
            <Button variant={hasPeople ? 'outline' : 'default'} onClick={(event) => edit({ kind: 'person' }, event.currentTarget)}><UserPlus />Add person</Button>
            {hasPeople && open.length > 0 && (
              <Button onClick={(event) => edit({ kind: 'assignment' }, event.currentTarget)}><Plus />Assign work</Button>
            )}
          </div>
        )}
      </div>
      {weeks.length > 0 && <StaffingClashes clashes={clashes} adjust={canEdit ? (record, trigger) => edit({ kind: 'assignment', record }, trigger) : null} />}
      {hasPeople && <WeeklyHours weeks={weeks} people={plan.people} edit={canEdit ? (record, trigger) => edit({ kind: 'person', record }, trigger) : null} />}
      {assignments.length > 0 && (
        <section aria-labelledby="assignments">
          <SectionHeader title="Assignments" id="assignments" />
          <ul className="divide-y rounded-lg border bg-card">
            {assignments.map(({ person, project, assignment }) => (
              <li key={assignment.id} className="flex items-center justify-between gap-2 px-4 py-3 @max-[15rem]:flex-col @max-[15rem]:items-start @max-[15rem]:px-2">
                <div className="grid min-w-0 flex-1 grid-cols-1 items-center gap-1 @min-[40rem]:grid-cols-[2fr_1.2fr_2fr_auto] @min-[40rem]:gap-4">
                  {project ? <Link className="font-medium underline underline-offset-4" href={`/pipeline/${encodeURIComponent(project.id)}`}>{project.name}</Link> : 'Deleted project'}
                  <span>{person.name}</span>
                  <span>{formatDate(assignment.monday)} – {formatDate(lastDay(assignment))}</span>
                  <span className="tabular-nums @min-[15rem]:text-right">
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
        <CapacityEditor edit={editor.edit} base={editor.base} projects={projects} close={() => setEditor(undefined)}
          returnFocus={() => {
            // Resolving a clash can remove the very button that opened the editor.
            const target = editor.trigger.isConnected ? editor.trigger : document.getElementById('staffing-clashes') ?? planner.current;
            target?.focus();
          }} />
      </Suspense>}
    </div>
  );
}
