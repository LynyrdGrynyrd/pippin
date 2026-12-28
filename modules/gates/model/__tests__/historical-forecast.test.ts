import { describe, expect, it } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { gateSnapshot } from '../decision-outcome';
import type { GateReviewRecord } from '../gate-review';
import type { PostLaunchReview } from '../post-launch-review';
import { checkForecasts, historyAtGate } from '../historical-forecast';

const project = makeProject({ actualLaunchDate: '2021-07-01' });
const createdAt = '2019-01-01T12:00:00.000Z';
const snapshot = {
  ...gateSnapshot(project, createdAt), criteriaVersion: 2,
  mainScores: { PA: 9, MA: 5, LMS: 5, LTS: 5, CNL: 5, TF: 5, EF: 5 },
};
const approval: GateReviewRecord = {
  id: 'go', projectId: project.id, gateNumber: 3, reviewDate: '2019-01-01', decision: 'go', rationale: 'Go',
  attendees: [], deliverables: [], mustMeet: [], shouldMeet: [], createdAt, updatedAt: createdAt, snapshot,
};
const final: PostLaunchReview = {
  id: 'final', projectId: project.id, reviewType: 'final', metFinancialObjectives: true, reviewedBy: 'Board',
  reviewedAt: '2022-04-01', createdAt: '2022-04-01T12:00:00.000Z', updatedAt: '2022-04-01T12:00:00.000Z',
};
const rows = (approvals = [approval], reviews = [final]) => historyAtGate([project], approvals, reviews, 3, '2025-01-01').rows;

describe('historical forecast evidence', () => {
  it('keeps a missed Initial review pending, even without an approval, until there is a Final verdict', () => {
    const launch = { ...project, stage: 'post-launch' as const };
    const initial = { ...final, reviewType: 'initial' as const, metFinancialObjectives: false };
    const history = historyAtGate([
      launch,
      { ...launch, id: 'new' },
      { ...launch, id: 'archived', status: 'completed' },
      { ...launch, id: 'killed', status: 'killed' },
      { ...launch, id: 'ai', trackType: 'ai-adoption' },
      { ...launch, id: 'earlier', stage: 'launch' },
    ], [], [initial], 5, '2025-01-01');
    expect(history.pending).toMatchObject([{ id: project.id, initial: true }, { id: 'new', initial: false }]);
    expect(history.rows).toEqual([]);
    expect(history.excluded).toMatchObject([{ id: 'archived', reason: 'Completed without a Final review' }]);
    const recorded = historyAtGate([launch], [approval], [initial, { ...final, metFinancialObjectives: false }], 3, '2025-01-01');
    expect(recorded.pending).toEqual([]);
    expect(recorded.rows).toMatchObject([{ id: project.id, met: false }]);
  });
  it('uses frozen scores even with no current evaluation, and never fills in older wording or a missing reapproval', () => {
    expect(rows()[0]).toMatchObject({ year: '2019', mainScores: { PA: 9 }, pc: 0.6 });
    expect(rows([{ ...approval, snapshot: { ...snapshot, criteriaVersion: 1 } }])[0]!.mainScores).toBeNull();
    const { snapshot: _snapshot, ...missing } = approval;
    expect(rows([approval, { ...missing, id: 'later', createdAt: '2020-01-01' }])).toEqual([]);
    expect(rows([{ ...approval, gateNumber: 4 }])).toEqual([]);
    expect(rows([{ ...approval, decision: 'hold' }])).toEqual([]);
  });
  it('excludes an initial review, invalid dates, late entry and future corrections', () => {
    expect(rows([approval], [{ ...final, reviewType: 'initial' }])).toEqual([]);
    expect(rows([{ ...approval, reviewDate: '2019-02-29' }])).toEqual([]);
    expect(rows([{ ...approval, createdAt: project.actualLaunchDate! }])).toEqual([]);
    expect(rows([{ ...approval, snapshot: { ...snapshot, capturedAt: final.reviewedAt } }])).toEqual([]);
    expect(rows([approval], [{ ...final, updatedAt: '2026-01-01' }])).toEqual([]);
    expect(rows([approval], [{ ...final, actualLaunchDate: '2018-01-01' }])).toEqual([]);
  });
  it('scores 40 later outcomes with only the 13 of 40 earlier verdicts that were known', () => {
    const group = (year: number, hits: number) => Array.from({ length: 40 }, (_, i) => ({
      day: year + '-01-01', known: year + '-10-01', met: i < hits, pc: 0.6,
    }));
    const data = [...group(2023, 31), ...group(2019, 13)];
    const result = checkForecasts(data);
    expect(result).toMatchObject({ tested: 40, eligible: 80, hits: 31 });
    expect(result.forecastBrier).toBeCloseTo(0.205, 6);
    expect(result.baselineBrier).toBeCloseTo(0.376875, 6);
    expect(checkForecasts(data.map((r) => ({ ...r, known: '2023-01-01' }))).tested).toBe(0);
    expect(checkForecasts(data.slice(11)).forecastBrier).toBeNull();
  });
  it('scores each approval year against the full earlier history, withholds small years and weights each test once', () => {
    const cohort = (year: number, n: number, hits: number, pc: number | null) =>
      Array.from({ length: n }, (_, i) => ({ day: year + '-01-01', known: year + '-09-01', met: i < hits, pc }));
    const result = checkForecasts([
      ...cohort(2023, 30, 0, 0.8),
      ...cohort(2022, 30, 30, 0.8),
      ...cohort(2021, 30, 15, null),
      ...cohort(2024, 1, 1, 0),
    ]);
    expect(result.years).toMatchObject([
      { year: '2021', matched: 30, eligible: 0, tested: 0, forecastBrier: null, baselineBrier: null },
      { year: '2022', eligible: 30, tested: 30, hits: 30, baselineBrier: 0.25 },
      { year: '2023', eligible: 30, tested: 30, hits: 0, baselineBrier: 0.5625 },
      { year: '2024', eligible: 1, tested: 1, hits: 1, forecastBrier: null, baselineBrier: null },
    ]);
    expect(result.years[1]!.forecastBrier).toBeCloseTo(0.04);
    expect(result.years[2]!.forecastBrier).toBeCloseTo(0.64);
    expect(result.forecastBrier).toBeCloseTo((30 * 0.04 + 30 * 0.64 + 1) / 61);
  });
});
