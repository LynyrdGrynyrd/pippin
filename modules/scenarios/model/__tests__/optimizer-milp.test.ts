import { describe, expect, it } from 'vitest';
import type { PrismProject } from '@/modules/projects/model';
import { optimizePortfolioExact } from '../optimizer-milp';
import { calculateScenarioResult, optimizePortfolio } from '../scenario-engine';
import { ALL_OVER_BUDGET_PROJECTS, GREEDY_COUNTEREXAMPLE_PROJECTS } from './optimizer-projects';

const [template] = GREEDY_COUNTEREXAMPLE_PROJECTS;
const project = (id: string, financials: Partial<PrismProject['financials']>, status: PrismProject['status'] = 'active'): PrismProject => ({
  ...template!,
  id,
  status,
  financials: { ...template!.financials, ...financials },
});

describe('optimizePortfolioExact', () => {
  it('finds the set ranking by PI misses', () => {
    expect(optimizePortfolio(GREEDY_COUNTEREXAMPLE_PROJECTS, 10)).toEqual(['p_high']);
    expect(optimizePortfolioExact(GREEDY_COUNTEREXAMPLE_PROJECTS, 10)?.toSorted()).toEqual(['p_mid_a', 'p_mid_b']);
  });

  it.each([
    { method: 'PI', optimize: optimizePortfolio },
    { method: 'exact', optimize: optimizePortfolioExact },
  ])('fits both projects to the cent with $method and drops one a cent below', ({ optimize }) => {
    const pool = [
      project('a', { ecv: 1_900, resourcesRemaining: 1_000.10 }),
      project('b', { ecv: 1_700, resourcesRemaining: 1_000.20 }),
    ];
    const both = optimize(pool, 2_000.30);
    expect(both?.toSorted()).toEqual(['a', 'b']);
    expect(calculateScenarioResult(pool, both!).totalResources).toBe(2_000.30);
    expect(optimize(pool, 2_000.29)).toEqual(['a']);
  });

  it('refuses a cent over budget even when the solver could fund almost all of a large project', () => {
    const pool = [
      project('a', { ecv: 1_900_000, resourcesRemaining: 2_500_000 }),
      project('b', { ecv: 1_700_000, resourcesRemaining: 2_040_000 }),
    ];
    expect(optimizePortfolioExact(pool, 4_539_999.99)).toEqual(['a']);
  });

  it('funds nothing when nothing fits, and nothing of an empty portfolio', () => {
    expect(optimizePortfolioExact(ALL_OVER_BUDGET_PROJECTS, 3)).toEqual([]);
    expect(optimizePortfolioExact([], 10)).toEqual([]);
  });

  it('takes the same candidates as ranking by PI: no loss, no person-days, no ECV missing, none killed', () => {
    const pool = [
      project('kept', { ecv: 1, resourcesRemaining: 1 }),
      project('on-hold', { ecv: 1, resourcesRemaining: 1 }, 'on-hold'),
      project('killed', { ecv: 100, resourcesRemaining: 1 }, 'killed'),
      project('loses', { ecv: -1, resourcesRemaining: 1 }),
      project('gate-1', { ecv: null, resourcesRemaining: 1 }),
      project('people', { ecv: 100, resourcesRemaining: 1, resourcesRemainingUnit: 'person-days' }),
      project('fully-paid', { ecv: 5, resourcesRemaining: 0 }),
    ];
    const expected = ['fully-paid', 'kept', 'on-hold'];
    expect(optimizePortfolioExact(pool, 2)?.toSorted()).toEqual(expected);
    expect(optimizePortfolio(pool, 2).toSorted()).toEqual(expected);
  });

  it('is worth as much as the best of every possible set', () => {
    // A fixed pseudo-random stream, so a failure repeats.
    let seed = 7;
    const next = (max: number) => (seed = (seed * 16807) % 2147483647) % max;
    for (let round = 0; round < 40; round++) {
      const pool = Array.from({ length: 8 }, (_, i) => project(`p${i}`, { ecv: 1 + next(50), resourcesRemaining: next(30) }));
      const budget = 20 + next(60);
      let best = 0;
      for (let mask = 0; mask < 256; mask++) {
        const set = pool.filter((_, i) => mask & (1 << i));
        const cost = set.reduce((sum, p) => sum + p.financials.resourcesRemaining, 0);
        if (cost <= budget) best = Math.max(best, set.reduce((sum, p) => sum + (p.financials.ecv ?? 0), 0));
      }
      const chosen = new Set(optimizePortfolioExact(pool, budget));
      const worth = pool.filter((p) => chosen.has(p.id)).reduce((sum, p) => sum + (p.financials.ecv ?? 0), 0);
      expect(worth, `round ${round}`).toBe(best);
    }
  });
});

describe('exact funding rules', () => {
  const [a, b, c] = GREEDY_COUNTEREXAMPLE_PROJECTS as [PrismProject, PrismProject, PrismProject];
  const pool = [a, b, c];
  it('enforces must fund, dependency and exclusion together, and refuses impossible sets', () => {
    const rules = [
      { type: 'must', projectId: b.id },
      { type: 'requires', projectId: b.id, otherId: a.id },
      { type: 'exclude', projectId: c.id },
    ] as const;
    expect(optimizePortfolioExact(pool, 17, rules)?.toSorted()).toEqual([a.id, b.id]);
    expect(optimizePortfolioExact(pool, 11.99, rules)).toBeNull();
    expect(optimizePortfolioExact([b, c], 50, rules)).toBeNull();
    expect(optimizePortfolioExact([a, c], 50, rules)).toBeNull();
    expect(optimizePortfolioExact(pool, 50, [...rules, { type: 'incompatible', projectId: a.id, otherId: b.id }])).toBeNull();
  });

  it('enforces lane caps to the cent', () => {
    expect(optimizePortfolioExact(pool, 30, [{ type: 'cap', lane: a.innovationType, amount: 9.99 }])).toEqual([a.id]);
  });

  it('accounts for either sign of a joint adjustment, only when both are funded', () => {
    const rule = { type: 'joint', projectId: b.id, otherId: c.id, amount: 10, reason: 'Shared tooling' } as const;
    expect(optimizePortfolioExact(pool, 12, [rule])?.toSorted()).toEqual([b.id, c.id]);
    expect(optimizePortfolioExact(pool, 10, [{ ...rule, amount: -5 }])).toEqual([a.id]);
    expect(optimizePortfolioExact(pool, 9, [rule])).toEqual([a.id]);
  });
});

describe('joint portfolio rules against enumeration', () => {
  it('matches the best feasible value, including signed benefits and impossible runs', () => {
    let seed = 117;
    const next = (max: number) => (seed = (seed * 16807) % 2147483647) % max;
    for (let round = 0; round < 35; round++) {
      const pool = Array.from({ length: 7 }, (_, index) => ({
        ...project(String(index), { ecv: next(70) + 1, resourcesRemaining: next(20) + 1 }),
        innovationType: index < 4 ? 'adjacent' as const : 'radical' as const,
      }));
      const budget = next(70) + 1;
      const cap = next(30) + 1;
      const joint = next(120) - 60 || 1;
      const ids = optimizePortfolioExact(pool, budget, [
        { type: 'must', projectId: '0' },
        { type: 'exclude', projectId: '6' },
        { type: 'requires', projectId: '1', otherId: '2' },
        { type: 'incompatible', projectId: '2', otherId: '3' },
        { type: 'cap', lane: 'adjacent', amount: cap },
        { type: 'joint', projectId: '4', otherId: '5', amount: joint, reason: 'Shared production' },
      ]);
      const value = (set: string[]) => set.reduce((sum, id) => sum + pool[Number(id)]!.financials.ecv!, 0) +
        (set.includes('4') && set.includes('5') ? joint : 0);
      let best = -Infinity;
      for (let mask = 0; mask < 128; mask++) {
        const has = (id: number) => Boolean(mask & (1 << id));
        if (!has(0) || has(6) || (has(1) && !has(2)) || (has(2) && has(3))) continue;
        const cost = (last: number) => pool.slice(0, last).reduce((sum, p, i) => sum + (has(i) ? p.financials.resourcesRemaining : 0), 0);
        if (cost(7) > budget || cost(4) > cap) continue;
        best = Math.max(best, value(pool.filter((_, i) => has(i)).map((p) => p.id)));
      }
      expect(ids === null ? -Infinity : value(ids), 'round ' + round).toBe(best);
    }
  });
});
