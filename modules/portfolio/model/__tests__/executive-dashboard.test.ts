import { describe, expect, it } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { capturePortfolio, snapshotSummary } from '../portfolio-snapshot';
import { executiveChanges, latestSnapshot } from '../executive-dashboard';

const capture = (projects: ReturnType<typeof makeProject>[], label = 'Review', date = '2026-12-01') =>
  capturePortfolio(projects, label, label, date + 'T12:00:00.000Z');
const { financials } = makeProject();

describe('executive review', () => {
  it('uses the latest capture, regardless of index order or storage mode', () => {
    const newer = capture([], 'Q4');
    const older = capture([], 'Q3', '2026-09-01');
    expect(latestSnapshot({ snapshots: [newer, older] })).toBe(newer);
    expect(latestSnapshot({ snapshotIndex: [older, newer].map(snapshotSummary) })).toEqual(snapshotSummary(newer));
    expect(latestSnapshot(null)).toBeUndefined();
  });

  it('keeps new projects, departures and provisional changes out of growth', () => {
    const changed = makeProject({ financials: { ...financials, devCost: 700000 } });
    const provisional = makeProject({ id: 'p', financials: { ...financials, probabilityCommercialSuccess: 0.5 } });
    const before = capture([makeProject(), makeProject({ id: 'gone' }), provisional]);
    const after = capture([makeProject({ id: 'new' }), changed, makeProject({ id: 'p' })]);
    expect(executiveChanges(before, after)).toMatchObject({
      priorValue: 1112500, currentValue: 1012500, ecvChange: -100000, comparable: 1, added: 1, removed: 1,
      changed: [{ id: changed.id }, { id: 'gone' }, { id: 'p', comparable: false }, { id: 'new' }],
    });
  });

  it('keeps revisions without a dollar change and omits unchanged projects', () => {
    const ids = ['still', 'budget', 'status', 'name', 'unit'];
    const projects = ids.map((id) => makeProject({ id }));
    const before = capture(projects);
    projects[1]!.financials.plannedCostByStage = { development: 900000 };
    projects[2]!.status = 'on-hold';
    projects[3]!.name = 'Revised name';
    projects[4]!.financials.resourcesRemainingUnit = 'person-days';
    const diff = executiveChanges(before, capture(projects));
    expect(diff.ecvChange).toBe(0);
    expect(diff.changed.map((row) => row.id)).toEqual(ids.slice(1));
    expect(diff.changed[0]?.revisions[0]?.next.plan).toBe(900000);
  });

  it('distinguishes no comparable projects from no movement', () => {
    const before = capture([makeProject()]);
    const after = capture([makeProject({ financials: { ...financials, validationCost: 0 } })]);
    expect(executiveChanges(before, after)).toMatchObject({
      priorValue: null, currentValue: null, ecvChange: null, comparable: 0,
    });
    expect(executiveChanges(before, before)).toMatchObject({ ecvChange: 0, changed: [] });
  });
});
