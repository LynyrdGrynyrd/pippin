import { csvRow, isActiveProject, type PrismProject } from '@/modules/projects/model';
import { hasLikelyYear } from '@/shared/lib/format-utils';
import * as z from '@/shared/lib/zod';

// Calendar dates have no time zone. Count whole days so a clock change cannot shift a week.
export function shiftDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}

export function mondayOf(day: string): string {
  const weekday = new Date(Date.parse(day)).getUTCDay();
  return shiftDays(day, -((weekday + 6) % 7));
}

const PersonSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, 'Enter a name.').max(100),
  role: z.string().trim().max(100),
  availableHours: z.int().min(0).max(168),
});

const AssignmentSchema = z.object({
  id: z.string().min(1),
  personId: z.string().min(1),
  projectId: z.string().min(1),
  monday: z.iso.date().refine((day) => hasLikelyYear(day) && new Date(Date.parse(day)).getUTCDay() === 1,
    'Choose a Monday from 2000 to 2099.'),
  weeks: z.int().min(1).max(52),
  hours: z.int().min(1).max(168),
});

export type CapacityPerson = z.output<typeof PersonSchema>;
export type Assignment = z.output<typeof AssignmentSchema>;

export function lastDay(work: Assignment): string {
  return shiftDays(work.monday, work.weeks * 7 - 1);
}

export const CapacityPlanSchema = z.object({
  people: z.array(PersonSchema),
  assignments: z.array(AssignmentSchema),
}).superRefine(({ people, assignments }, ctx) => {
  const peopleIds = new Set(people.map((person) => person.id));
  if (peopleIds.size !== people.length || new Set(assignments.map((work) => work.id)).size !== assignments.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate person or assignment ID.' });
  }
  const names = people.map(({ name, role }) => JSON.stringify([name, role]).toLowerCase());
  if (new Set(names).size !== names.length) {
    ctx.addIssue({ code: 'custom', message: 'This name and role are already on the team. Give the person a distinct name or role.' });
  }
  const ends = new Map<string, number>();
  for (const work of assignments.toSorted((a, b) => a.monday.localeCompare(b.monday))) {
    if (!peopleIds.has(work.personId)) {
      ctx.addIssue({ code: 'custom', message: 'Reassign or remove this person’s work first.' });
    }
    const key = JSON.stringify([work.personId, work.projectId]);
    const start = Date.parse(work.monday);
    if (start < (ends.get(key) ?? 0)) {
      ctx.addIssue({ code: 'custom', message: 'This person is already assigned to that project in one of these weeks. Edit the existing assignment or choose different weeks.' });
    }
    ends.set(key, start + work.weeks * 7 * 86_400_000);
  }
});

export type CapacityPlan = z.output<typeof CapacityPlanSchema>;

type Work = { assignment: Assignment; person: CapacityPerson; project: PrismProject | undefined };
type Load = { monday: string; person: CapacityPerson; assignments: Work[]; needed: number; short: number };

/** Only explicit assignments to open projects reserve time. A project roster alone has no dates. */
export function staffingSchedule(plan: CapacityPlan, projects: readonly PrismProject[]) {
  const byProject = new Map(projects.map((project) => [project.id, project]));
  const people = new Map(plan.people.map((person) => [person.id, person]));
  const calendar = new Map<string, Map<string, Load>>();
  const assignments = plan.assignments.map((assignment) => {
    const person = people.get(assignment.personId)!;
    const project = byProject.get(assignment.projectId);
    const work = { assignment, person, project };
    if (!project || !isActiveProject(project)) return work;
    for (let i = 0; i < assignment.weeks; i++) {
      const monday = shiftDays(assignment.monday, i * 7);
      const loads = calendar.get(monday) ?? new Map<string, Load>();
      const load: Load = loads.get(person.id) ?? { monday, person, assignments: [], needed: 0, short: 0 };
      load.assignments.push(work);
      load.needed += assignment.hours;
      load.short = Math.max(0, load.needed - person.availableHours);
      loads.set(person.id, load);
      calendar.set(monday, loads);
    }
    return work;
  });
  const weeks = [...calendar.keys()].sort().map((monday) => ({ monday, loads: calendar.get(monday)! }));
  const clashes = weeks.flatMap(({ loads }) => [...loads.values()].filter((load) => load.short > 0));
  return { assignments, weeks, clashes };
}

/** A continuous window includes weeks with no bookings. Someone else's unused hours cannot cover a shortage. */
export function staffingWindow(weeks: ReturnType<typeof staffingSchedule>['weeks'], team: CapacityPerson[], firstMonday: string, size: number) {
  const mondays = Array.from({ length: size }, (_, i) => shiftDays(firstMonday, i * 7));
  const calendar = new Map(weeks.map(({ monday, loads }) => [monday, loads]));
  const empty = (monday: string) => ({ monday, assignments: [] as Work[], needed: 0, short: 0 });
  const projects = new Map<string, { id: string; name: string; cells: ReturnType<typeof empty>[] }>();
  let needed = 0;
  let short = 0;
  const people = team.map((person) => {
    const cells = mondays.map((monday, index) => {
      const load = calendar.get(monday)?.get(person.id);
      if (!load) return empty(monday);
      needed += load.needed;
      short += load.short;
      for (const work of load.assignments) {
        if (!work.project) continue;
        const { id, name } = work.project;
        const project = projects.get(id) ?? { id, name, cells: mondays.map(empty) };
        const cell = project.cells[index]!;
        cell.needed += work.assignment.hours;
        cell.assignments.push(work);
        projects.set(id, project);
      }
      return load;
    });
    return { person, cells };
  });
  const bookings = [...projects.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { mondays, people, bookings, needed, short };
}

/** Keep the load on one row per person-week, including when several projects share it. */
export function staffingCsv(window: ReturnType<typeof staffingWindow>): string {
  const rows = [csvRow(['Monday', 'Person', 'Role', 'Available hours', 'Assigned hours', 'Free hours', 'Shortage hours', 'Assignments'])];
  for (const { person, cells } of window.people) {
    for (const { monday, needed, short, assignments } of cells) {
      rows.push(csvRow([
        monday, person.name, person.role, person.availableHours, needed, Math.max(0, person.availableHours - needed), short,
        assignments.map(({ project, assignment }) => `${project?.name} (${assignment.hours} h)`).join('\n'),
      ]));
    }
  }
  return rows.join('\r\n');
}

// The dates and hours can be filled in before choosing a person.
const BookingSchema = AssignmentSchema.omit({ personId: true });

/** Compare the two schedules on every person-week the booking occupies or releases. */
export function assignmentPreview(plan: CapacityPlan, projects: readonly PrismProject[], draft: Assignment) {
  const project = projects.find((p) => p.id === draft.projectId);
  if (!project || !isActiveProject(project) || !BookingSchema.safeParse(draft).success) return null;

  const before = staffingSchedule(plan, projects);
  const current = new Map(before.weeks.map(({ monday, loads }) => [monday, loads]));
  const proposed = Array.from({ length: draft.weeks }, (_, i) => shiftDays(draft.monday, i * 7));
  const options = new Map<string, { overlap: boolean; remaining: number }>();
  for (const person of plan.people) {
    let overlap = false;
    let peak = 0;
    for (const monday of proposed) {
      const load = current.get(monday)?.get(person.id);
      if (!load) continue;
      let needed = load.needed;
      for (const { assignment } of load.assignments) {
        // A move replaces the old booking, even if its dates or hours also change.
        if (assignment.id === draft.id) needed -= assignment.hours;
        else if (assignment.projectId === draft.projectId) overlap = true;
      }
      peak = Math.max(peak, needed);
    }
    options.set(person.id, { overlap, remaining: person.availableHours - peak - draft.hours });
  }
  const choice = options.get(draft.personId);
  if (!choice) return { options };
  if (choice.overlap) return { options, impact: null };

  const previous = before.assignments.find(({ assignment }) => assignment.id === draft.id);
  const old = previous?.project && isActiveProject(previous.project) ? previous.assignment : undefined;
  const affected = [old?.personId, draft.personId];
  const assignments = plan.assignments.filter((work) => affected.includes(work.personId) && work.id !== draft.id);
  const after = staffingSchedule({ people: plan.people, assignments: [...assignments, draft] }, projects);
  const next = new Map(after.weeks.map(({ monday, loads }) => [monday, loads]));
  const peak = proposed.map((monday) => next.get(monday)!.get(draft.personId)!)
    .reduce((a, b) => a.needed >= b.needed ? a : b);

  const released = old ? Array.from({ length: old.weeks }, (_, i) => shiftDays(old.monday, i * 7)) : [];
  const weeks = [...new Set([...released, ...proposed])].sort().flatMap((monday) => {
    const people = new Set<CapacityPerson>();
    if (previous && released.includes(monday)) people.add(previous.person);
    if (proposed.includes(monday)) people.add(peak.person);
    return [...people].map((person) => ({
      monday, person,
      before: current.get(monday)?.get(person.id)?.needed ?? 0,
      after: next.get(monday)?.get(person.id)?.needed ?? 0,
    }));
  });
  const resolved = weeks.filter((row) => row.before > row.person.availableHours && row.after <= row.person.availableHours).length;
  const introduced = weeks.filter((row) => row.before <= row.person.availableHours && row.after > row.person.availableHours).length;
  const ongoing = weeks.filter((row) => row.before > row.person.availableHours && row.after > row.person.availableHours).length;
  const shortage = (when: 'before' | 'after') => weeks.reduce((sum, row) => sum + Math.max(0, row[when] - row.person.availableHours), 0);
  return { options, impact: { project, peak, weeks, resolved, introduced, ongoing, shortBefore: shortage('before'), shortAfter: shortage('after') } };
}
