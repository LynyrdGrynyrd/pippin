import { describe, expect, it } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { assignmentPreview, CapacityPlanSchema, mondayOf, staffingCsv, staffingSchedule, staffingWindow, type CapacityPlan } from '../capacity';
import { DEFAULT_PORTFOLIO_SETTINGS, PortfolioSettingsSchema } from '../prism-portfolio';

const projects = [makeProject({ id: 'one', name: 'Alpha' }), makeProject({ id: 'two', name: 'Beta' })];
const person = { id: 'one', name: 'Rowan', role: 'Engineer', availableHours: 30 };
const first = { id: 'a', personId: 'one', projectId: 'one', monday: '2026-12-28', weeks: 2, hours: 30 };
const second = { id: 'b', personId: 'one', projectId: 'two', monday: '2027-01-04', weeks: 2, hours: 12 };
const plan: CapacityPlan = {
  people: [person, { ...person, id: 'two', name: 'Taylor' }],
  assignments: [second, first],
};

describe('weekly staffing', () => {
  it('keeps a portfolio without assignments empty and preserves a plan through the storage schema', () => {
    expect(PortfolioSettingsSchema.parse(DEFAULT_PORTFOLIO_SETTINGS)).not.toHaveProperty('capacityPlan');
    const settings = PortfolioSettingsSchema.parse({ ...DEFAULT_PORTFOLIO_SETTINGS, capacityPlan: plan });
    expect(settings.capacityPlan).toEqual(plan);
  });

  it('shows the two projects behind a clash, even with spare hours elsewhere on the team', () => {
    const { weeks, clashes } = staffingSchedule(plan, projects);
    expect(weeks.map((week) => [week.monday, week.loads.get('one')?.needed])).toEqual([
      ['2026-12-28', 30], ['2027-01-04', 42], ['2027-01-11', 12],
    ]);
    expect(clashes).toHaveLength(1);
    expect(clashes[0]).toMatchObject({ monday: '2027-01-04', person, needed: 42, short: 12 });
    expect(clashes[0]?.assignments.map((work) => work.project?.name).sort()).toEqual(['Alpha', 'Beta']);
    expect(staffingSchedule({ ...plan, people: [{ ...person, availableHours: 42 }] }, projects).clashes).toEqual([]);
  });

  it('releases closed and deleted projects and retains work assigned to a person with zero availability', () => {
    const closed = makeProject({ id: 'one', status: 'completed' });
    expect(staffingSchedule(plan, [closed]).weeks).toEqual([]);
    const unavailable = { ...plan, people: [{ ...person, availableHours: 0 }] };
    expect(staffingSchedule(unavailable, projects).clashes.map((row) => row.short)).toEqual([30, 42, 12]);
  });

  it('uses calendar weeks, including a Sunday and a change of year', () => {
    expect(mondayOf('2027-01-03')).toBe('2026-12-28');
    expect(mondayOf('2027-01-04')).toBe('2027-01-04');
  });

  it('rejects duplicate and dangling assignments, impossible weeks, and unsafe hours', () => {
    for (const fields of [
      { id: first.id }, { personId: 'unknown' }, { projectId: first.projectId }, { monday: '2027-01-05' },
      { monday: '0027-01-04' }, { monday: '2027-02-30' }, { weeks: 0 }, { weeks: 53 }, { hours: 0 }, { hours: 169 },
    ]) {
      expect(CapacityPlanSchema.safeParse({ ...plan, assignments: [first, { ...second, ...fields }] }).success).toBe(false);
    }
    expect(CapacityPlanSchema.safeParse({ ...plan, people: [person, person] }).success).toBe(false);
    expect(CapacityPlanSchema.safeParse({ ...plan, people: [{ ...person, availableHours: -1 }] }).success).toBe(false);
    expect(CapacityPlanSchema.safeParse({ ...plan, assignments: [first, { ...second, projectId: first.projectId, monday: '2027-01-11' }] }).success).toBe(true);
  });
});

describe('assignment preview', () => {
  it('checks every candidate across the full booking and flags conflicts on another week', () => {
    const proposal = { ...first, personId: 'two' };
    const result = assignmentPreview(plan, projects, proposal)!;
    expect(result.options.get('one')).toEqual({ overlap: false, remaining: -12 });
    expect(result.options.get('two')).toEqual({ overlap: false, remaining: 0 });
    expect(result.impact?.peak).toMatchObject({ monday: '2026-12-28', needed: 30, short: 0 });
    expect(result.impact?.weeks).toEqual([
      { monday: '2026-12-28', person, before: 30, after: 0 },
      { monday: '2026-12-28', person: plan.people[1], before: 0, after: 30 },
      { monday: '2027-01-04', person, before: 42, after: 12 },
      { monday: '2027-01-04', person: plan.people[1], before: 0, after: 30 },
    ]);
    expect(result.impact).toMatchObject({ resolved: 1, introduced: 0 });
    expect(plan.assignments).toEqual([second, first]);
  });

  it('shows a clash moved to a different week even if the total number is unchanged', () => {
    const draft = { ...first, monday: '2027-01-11', weeks: 1 };
    const change = assignmentPreview(plan, projects, draft)?.impact;
    expect(change?.weeks).toEqual([
      { monday: '2026-12-28', person, before: 30, after: 0 },
      { monday: '2027-01-04', person, before: 42, after: 12 },
      { monday: '2027-01-11', person, before: 12, after: 42 },
    ]);
    expect(change).toMatchObject({ resolved: 1, introduced: 1 });
  });

  it('counts a resized booking once and releases work on closed projects', () => {
    const closed = makeProject({ id: 'two', status: 'completed' });
    const change = assignmentPreview(plan, [projects[0]!, closed], { ...first, weeks: 1, hours: 8 })!;
    expect(change.options.get('one')?.remaining).toBe(22);
    expect(change.impact?.weeks).toEqual([
      { monday: '2026-12-28', person, before: 30, after: 8 },
      { monday: '2027-01-04', person, before: 30, after: 0 },
    ]);
    expect(assignmentPreview(plan, [closed], second)).toBeNull();
    expect(assignmentPreview(plan, projects, { ...first, hours: 0 })).toBeNull();
  });

  it('distinguishes an ongoing shortage on the old person from a resolved clash', () => {
    const overloaded = { ...plan, people: [{ ...person, availableHours: 10 }, plan.people[1]!] };
    const result = assignmentPreview(overloaded, projects, { ...first, personId: 'two' });
    expect(result?.impact).toMatchObject({ resolved: 1, introduced: 0, ongoing: 1 });
    expect(result?.impact?.weeks[2]).toMatchObject({ monday: '2027-01-04', before: 42, after: 12 });
  });

  it('can show who has enough time before a new booking has a person', () => {
    const draft = { ...second, id: 'new', personId: '', monday: '2026-12-21', weeks: 1, hours: 20 };
    const preview = assignmentPreview(plan, projects, draft);
    expect(preview?.options.get('two')).toEqual({ overlap: false, remaining: 10 });
    expect(preview?.impact).toBeUndefined();
  });

  it('marks overlapping candidates and withholds a duplicate booking from the impact preview', () => {
    const draft = { ...second, id: 'new', monday: '2027-01-11', hours: 1 };
    const preview = assignmentPreview(plan, projects, draft)!;
    expect(preview.options.get('one')?.overlap).toBe(true);
    expect(preview.impact).toBeNull();
    expect(assignmentPreview(plan, projects, { ...draft, personId: 'two' })?.impact?.weeks[0]).toEqual({
      monday: '2027-01-11', person: plan.people[1], before: 0, after: 1,
    });
  });
});

describe('calendar window', () => {
  it('includes empty weeks, keeps shortages personal, and exposes project bookings across a year boundary', () => {
    const weeks = staffingSchedule(plan, projects).weeks;
    const { mondays, people, bookings, short, needed } = staffingWindow(weeks, plan.people, '2026-12-21', 4);
    expect(mondays).toEqual(['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11']);
    expect(needed).toBe(84);
    expect(short).toBe(12);
    expect(people[0]?.cells.map((week) => week.needed)).toEqual([0, 30, 42, 12]);
    expect(people[1]?.cells.map((week) => week.needed)).toEqual([0, 0, 0, 0]);
    expect(bookings.find((row) => row.id === 'two')?.cells.map((week) => week.needed)).toEqual([0, 0, 12, 12]);
  });

  it('downloads one row per person and calendar week without echoing account ids or executing spreadsheet strings', () => {
    const named = { ...person, name: '=a', role: 'Manager, Technical' };
    const schedule = staffingSchedule({ assignments: [first], people: [named] }, [makeProject({ id: 'one', name: '@Alpha' })]);
    const weeks = staffingWindow(schedule.weeks, [named], '2026-12-21', 2);
    const rows = staffingCsv(weeks).split('\r\n');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toContain(`2026-12-21,'=a,"Manager, Technical",30,0,30,0`);
    expect(rows[2]).toContain(`2026-12-28,'=a,"Manager, Technical",30,30,0,0,'@Alpha (30 h)`);
  });
});
