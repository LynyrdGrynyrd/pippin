import { isActiveProject, type PrismProject } from '@/modules/projects/model';
import { hasLikelyYear } from '@/shared/lib/format-utils';
import * as z from '@/shared/lib/zod';

// Calendar dates have no time zone. Count whole days so a clock change cannot shift a week.
function shiftDays(day: string, days: number): string {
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
