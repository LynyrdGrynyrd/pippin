import { describe, expect, it } from 'vitest';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { deriveFinancials } from '@/modules/projects/model';
import { appliedAdjustments, changedInputs, probabilityTests, runInputs, unvaluedExposure } from '../funding-analysis';
import { ScenarioSchema } from '../scenario';

const a = makeProject({ id: 'a', name: 'Alpha' });
const b = makeProject({ id: 'b', name: 'Beta' });

describe('funding evidence', () => {
  it('keeps inputs through storage and flags changes outside the selection without treating edits to notes as financial changes', () => {
    const inputs = runInputs([a, b], ['a']);
    const saved = ScenarioSchema.parse({
      name: 'Decision', id: 'd', includedProjectIds: ['a'], createdAt: '', updatedAt: '',
      optimizer: { method: 'pi', budget: 2e6, inputs },
    });
    expect(changedInputs(saved.optimizer!, [{ ...a, name: 'Renamed' }, b])).toEqual([]);
    const cost = { ...b, financials: { ...b.financials, resourcesRemaining: 999 } };
    expect(changedInputs(saved.optimizer!, [a, cost])).toEqual(['Beta']);
    expect(changedInputs(saved.optimizer!, [b])).toEqual(['Alpha']);
  });

  it('applies the joint adjustment only for a live pair in this selection', () => {
    const rules = [{ type: 'joint' as const, projectId: 'a', otherId: 'b', amount: 400, reason: 'Reuse' }];
    expect(appliedAdjustments(rules, [a, b], ['a', 'b'])).toEqual(rules);
    expect(appliedAdjustments(rules, [a, b], ['b'])).toEqual([]);
    expect(appliedAdjustments(rules, [a], ['a', 'b'])).toEqual([]);
  });

  it('tests the correct gate and the opposite direction for a removed project, with an exact tie threshold', () => {
    const rows = probabilityTests([a], [b], 100_000);
    const added = rows.find((row) => row.project.id === 'a' && row.label === 'Pc')!;
    const removed = rows.find((row) => row.project.id === 'b' && row.label === 'Pc')!;
    expect(added.lowDelta).toBeCloseTo(-100_000);
    expect(removed.lowDelta).toBeCloseTo(300_000);
    expect(added.threshold).toBeCloseTo(0.575);
    expect(removed.threshold).toBeCloseTo(0.625);
    const launch = { ...a, stage: 'launch' as const, processVariant: 'xpress' as const };
    const project = { ...launch, financials: deriveFinancials(launch) };
    expect(probabilityTests([project], [], 100_000).map(({ label }) => label)).toEqual(['Pc']);
    expect(probabilityTests([{ ...a, financials: { ...a.financials, ecv: null } }], [], 1)).toEqual([]);
  });

  it('keeps unvalued known dollars separate from missing costs and days', () => {
    const early = { ...a, financials: { ...a.financials, ecv: null } };
    const blank = { ...b, financials: { ...b.financials, devCost: 0, resourcesRemaining: 1_200_000 } };
    const days = { ...a, id: 'c', financials: { ...a.financials, resourcesRemaining: 50, resourcesRemainingUnit: 'person-days' as const } };
    expect(unvaluedExposure([early, blank, days], [])).toEqual({ count: 3, dollars: 3_000_000, incomplete: 1, days: 50 });
    expect(unvaluedExposure([early, blank, days], ['a'])).toMatchObject({ dollars: 1_200_000, count: 2 });
  });
});

it('never labels projects counted only in days, or entirely blank estimates, as free', () => {
  const days = { ...a, financials: { ...a.financials, resourcesRemaining: 40, resourcesRemainingUnit: 'person-days' as const } };
  const blank = { ...b, financials: { ...b.financials, resourcesRemaining: 0, devCost: 0, commercializationCost: 0, validationCost: 0 } };
  expect(unvaluedExposure([days], [])).toMatchObject({ dollars: null, days: 40 });
  expect(unvaluedExposure([blank], [])).toMatchObject({ dollars: null, incomplete: 1 });
});
