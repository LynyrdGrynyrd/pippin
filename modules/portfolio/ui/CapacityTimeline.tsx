'use client';

import { ArrowRightLeft, ChevronLeft, ChevronRight, Download, GripVertical, Pencil } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { staffingWindow, staffingCsv, shiftDays, mondayOf, type Assignment, type CapacityPerson, type staffingSchedule } from '@/modules/portfolio/model/capacity';
import { FilterChip } from '@/shared/components/FilterChip';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { useIsMobile } from '@/shared/hooks/use-mobile';
import { downloadCsv } from '@/shared/lib/download-csv';
import { formatDate, hasLikelyYear, todayIso } from '@/shared/lib/format-utils';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';
import type { CapacityEdit } from './CapacityEditor';

type Schedule = ReturnType<typeof staffingSchedule>;
type Window = ReturnType<typeof staffingWindow>;
type Destination = Pick<Assignment, 'monday' | 'personId'>;
type Edit = (edit: CapacityEdit, trigger: HTMLElement) => void;
const FIRST = '2000-01-03';
const LAST = '2099-12-31';
const smallButton = 'max-w-full h-auto min-h-9 whitespace-normal @max-[13rem]:px-1';

export function CapacityTimeline({ weeks, people, edit, start, goTo, exportProblem }: Pick<Schedule, 'weeks'> & {
  people: CapacityPerson[];
  edit: Edit | null;
  start: string;
  goTo: (monday: string) => void;
  exportProblem: (() => string | null) | undefined;
}) {
  const mobile = useIsMobile();
  const size = mobile ? 1 : 4;
  const view = useMemo(() => staffingWindow(weeks, people, start, size), [weeks, people, start, size]);
  const [byProject, setByProject] = useState(false);
  const [target, setTarget] = useState<Destination>();
  const dragging = useRef<{ record: Assignment; trigger: HTMLElement } | null>(null);
  const first = weeks[0]?.monday;
  const end = view.mondays.at(-1)!;
  const through = weeks.at(-1)?.monday ?? LAST;
  const previous = shiftDays(start, -size * 7);
  const next = shiftDays(start, size * 7);

  function download() {
    const problem = exportProblem?.();
    if (problem) {
      toast.error(problem);
      return;
    }
    downloadCsv(`pippin-staffing-${start}.csv`, staffingCsv(view));
  }

  function stopDragging() {
    dragging.current = null;
    setTarget(undefined);
  }

  function cell({ monday, assignments, needed, short }: Window['people'][number]['cells'][number], person?: CapacityPerson) {
    const active = person && target?.personId === person.id && target.monday === monday;
    const canDrop = edit && person && hasLikelyYear(monday);
    return (
      <TableCell key={monday} data-week={monday}
        className={cn('p-2 align-top tabular-nums @max-[17rem]:border-t', active && 'bg-primary/10 outline-2 -outline-offset-2 outline-primary')}
        onDragOver={(event) => {
          if (!canDrop || !dragging.current) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          if (!active) setTarget({ personId: person.id, monday });
        }}
        onDrop={(event) => {
          const booking = dragging.current;
          if (!canDrop || !booking) return;
          event.preventDefault();
          stopDragging();
          // Only accept an assignment that is still part of this schedule. Never deserialize a transfer.
          if (!weeks.some((week) => week.loads.get(booking.record.personId)?.assignments.some((work) => work.assignment === booking.record))) {
            toast.error('The schedule changed. Choose the booking again.');
            return;
          }
          edit({ kind: 'assignment', record: booking.record, moveTo: { personId: person.id, monday } }, booking.trigger);
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span aria-hidden="true" className="hidden @max-[17rem]:block">{formatDate(monday)}</span>
          <span className="font-semibold">{needed} h</span>
          {short > 0 ? <StatusBadge tone="warning">Short by {short} h</StatusBadge> : person && (
            <span className="text-xs text-muted-foreground">{person.availableHours - needed} h free</span>
          )}
        </div>
        <div className="mt-1 grid grid-cols-1 gap-1">
          {assignments.map(({ assignment, person: booked, project }) => {
            const name = person ? project?.name : booked.name;
            const description = `${project?.name} for ${booked.name} · ${formatDate(monday)} · ${assignment.hours} h/week for ${assignment.weeks} ${assignment.weeks === 1 ? 'week' : 'weeks'}`;
            const card = 'flex min-h-10 min-w-0 flex-col gap-1 rounded-md border bg-primary/5 px-2 py-1.5 text-left text-xs wrap-anywhere';
            const content = (
              <>
                <span className="line-clamp-2 font-medium">{name}</span>
                <span className="flex flex-wrap items-center justify-between gap-1 text-muted-foreground">
                  {assignment.hours} h
                  {edit && (person ? <GripVertical aria-hidden className="size-4 print:hidden" /> : <ArrowRightLeft aria-hidden className="size-4 print:hidden" />)}
                </span>
              </>
            );
            if (!edit) return <div key={assignment.id} title={description} className={card}>{content}</div>;
            return (
              <button key={assignment.id} type="button" draggable={!!person}
                aria-label={`Move ${description}`}
                title={person ? 'Drag to a person and first week or select to move · ' + description : 'Move · ' + description}
                className={cn(card, 'hover:border-primary focus-visible:outline-2 focus-visible:outline-ring', person && 'cursor-grab active:cursor-grabbing')}
                onClick={(event) => edit({ kind: 'assignment', record: assignment, moveTo: { personId: booked.id, monday: assignment.monday } }, event.currentTarget)}
                onDragStart={(event) => {
                  if (!person) return;
                  dragging.current = { record: assignment, trigger: event.currentTarget };
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('application/x-pippin-assignment', 'move');
                }}
                onDragEnd={stopDragging}
              >{content}</button>
            );
          })}
        </div>
      </TableCell>
    );
  }

  return (
    <section aria-labelledby="weekly-hours" id="staffing-timeline" tabIndex={-1} className="flex min-w-0 scroll-mt-20 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <SectionHeader title="Weekly hours" id="weekly-hours" className="mb-0 flex-1" />
        <div role="group" aria-label="Group weekly hours by" className="flex flex-wrap gap-2 print:hidden">
          <FilterChip active={!byProject} onClick={() => setByProject(false)}>People</FilterChip>
          <FilterChip active={byProject} onClick={() => setByProject(true)}>Projects</FilterChip>
        </div>
        {exportProblem && (
          <Button variant="outline" size="sm" className={smallButton + ' print:hidden'} onClick={download}>
            <Download aria-hidden />Export weekly CSV
          </Button>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 print:hidden">
        <div className="grid w-full max-w-[17rem] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 @max-[16rem]:grid-cols-2">
          <Button variant="outline" size="icon" aria-label={mobile ? 'Previous week' : 'Earlier weeks'} disabled={start <= FIRST}
            onClick={() => goTo(previous < FIRST ? FIRST : previous)}><ChevronLeft /></Button>
          <Input aria-label="Go to date" className="min-w-0 max-w-full px-2 @max-[16rem]:col-span-2 @max-[16rem]:row-start-1" type="date" min={FIRST} max={LAST}
            key={start} defaultValue={hasLikelyYear(start) ? start : ''}
            onChange={(event) => {
              const field = event.currentTarget;
              if (field.value && field.validity.valid && hasLikelyYear(field.value)) goTo(mondayOf(field.value));
            }} />
          <Button variant="outline" size="icon" aria-label={mobile ? 'Next week' : 'Later weeks'}
            disabled={next > LAST && next > through} onClick={() => goTo(next)}><ChevronRight /></Button>
        </div>
        <Button size="sm" variant="outline" className={smallButton} onClick={() => goTo(mondayOf(todayIso()))}>This week</Button>
        {first && <Button size="sm" variant="ghost" className={smallButton} onClick={() => goTo(first)}>First booking</Button>}
      </div>
      <div aria-live="polite" className="flex flex-wrap items-center gap-2 tabular-nums">
        <p>{formatDate(start)} – {formatDate(shiftDays(end, 6))} · {view.needed} h assigned</p>
        {view.short > 0 && <StatusBadge tone="warning">Shortage of {view.short} h</StatusBadge>}
      </div>
      <Table className="table-fixed @max-[17rem]:grid @max-[17rem]:grid-cols-1"
        aria-label={byProject ? 'Project hours by week starting Monday' : 'Hours needed by week starting Monday'}
        scrollLabel={byProject ? 'Weekly hours by project' : 'Weekly hours by person'} wrapperClassName="rounded-lg border bg-card">
        <TableHeader className="@max-[17rem]:sr-only">
          <TableRow className="bg-muted/50">
            <TableHead scope="col" className="px-2 md:w-1/5">{byProject ? 'Project' : 'Person'}</TableHead>
            {view.mondays.map((monday) => <TableHead scope="col" key={monday} className="px-2">{formatDate(monday)}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody className="@max-[17rem]:grid @max-[17rem]:grid-cols-1">
          {byProject ? view.bookings.map(({ id, name, cells }) => (
            <TableRow key={id} className="@max-[17rem]:grid @max-[17rem]:grid-cols-1">
              <TableHead scope="row" className="h-auto p-2 align-top text-foreground">{name}</TableHead>
              {cells.map((entry) => cell(entry))}
            </TableRow>
          )) : view.people.map(({ person, cells }) => (
            <TableRow key={person.id} className="@max-[17rem]:grid @max-[17rem]:grid-cols-1">
              <TableHead scope="row" className="h-auto p-2 align-top text-foreground">
                <div className="flex flex-wrap items-start justify-between gap-1">
                  <div className="min-w-0 flex-1">
                    {person.name}
                    {person.role && <span className="block text-xs font-normal text-muted-foreground">{person.role}</span>}
                    <span className="block font-normal">{person.availableHours} h available</span>
                  </div>
                  {edit && (
                    <Button size="icon" variant="ghost" className="size-8 shrink-0 print:hidden" aria-label={`Edit person ${person.name}`}
                      onClick={(event) => edit({ kind: 'person', record: person }, event.currentTarget)}>
                      <Pencil aria-hidden />
                    </Button>
                  )}
                </div>
              </TableHead>
              {cells.map((entry) => cell(entry, person))}
            </TableRow>
          ))}
          {byProject && !view.bookings.length && (
            <TableRow><TableCell colSpan={size + 1}>No projects booked in these weeks.</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  );
}
