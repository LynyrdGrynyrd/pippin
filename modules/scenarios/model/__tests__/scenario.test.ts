import { describe, expect, it } from 'vitest';
import { ScenarioSchema } from '../scenario';

describe('ScenarioSchema', () => {
  const stored = {
    id: 's1',
    name: 'Older',
    includedProjectIds: ['p1'],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  // Nothing ever wrote a scenario's own resource limit or unit; a record that still has them loads without them.
  it('drops the resource limit and unit an older record may carry', () => {
    const scenario = ScenarioSchema.parse({
      ...stored,
      resourceConstraint: 1_000_000,
      resourceUnit: 'dollars',
    });
    expect(scenario).toStrictEqual(stored);
  });

  it.each(['pi', 'exact'])('keeps the full budget and the %s method together', (method) => {
    const scenario = { ...stored, optimizer: { budget: 4_539_999.99, method } };
    expect(ScenarioSchema.parse(scenario)).toStrictEqual(scenario);
  });

  it.each([0, -1, 4.999, NaN, Infinity, '1000'])('refuses an invalid budget of %s', (budget) => {
    expect(ScenarioSchema.safeParse({ ...stored, optimizer: { budget, method: 'pi' } }).success).toBe(false);
  });

  it.each([undefined, null, { budget: 10 }, { method: 'pi' }, { budget: 10, method: 'other' }])('refuses malformed optimizer settings %j', (optimizer) => {
    expect(ScenarioSchema.safeParse({ ...stored, optimizer }).success).toBe(false);
  });
});

describe('Saved funding assumptions', () => {
  const plan = (rules: unknown[]) => ({
    id: 'run', name: 'Committee', includedProjectIds: ['a', 'b'], createdAt: '', updatedAt: '',
    optimizer: { budget: 100, method: 'exact', excludeOnHold: true, rules },
  });
  const benefit = { type: 'joint', projectId: 'a', otherId: 'b', amount: 30, reason: 'Shared tooling' };
  it('retains rules and the hold exclusion', () => {
    const scenario = plan([benefit, { type: 'must', projectId: 'a' }]);
    expect(ScenarioSchema.parse(scenario)).toStrictEqual(scenario);
  });

  it.each([{ ...benefit, otherId: 'a' }, { ...benefit, amount: 0.001 }, { ...benefit, reason: ' ' }])('rejects malformed adjustments', (rule) => {
    expect(ScenarioSchema.safeParse(plan([rule])).success).toBe(false);
  });
});
