import { describe, expect, it } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { CapacityPlanSchema, mondayOf, staffingSchedule, type CapacityPlan } from '../capacity';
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
