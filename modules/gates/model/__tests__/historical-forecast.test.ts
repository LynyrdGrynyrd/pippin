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
});
