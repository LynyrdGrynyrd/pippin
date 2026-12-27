/**
 * The exact portfolio optimizer: the set of projects worth the most within the budget, solved as a
 * 0-1 knapsack with YALPS. Ranking by PI (`optimizePortfolio` in scenario-engine.ts) is Cooper's method
 * and the default; it can miss this set, since a project is funded whole or not at all.
 *
 * @see Lorie & Savage (1955). "Three Problems in Rationing Capital." *Journal of Business* 28(4): 229–239.
 * @see Land & Doig (1960). "An Automatic Method of Solving Discrete Programming Problems." *Econometrica* 28: 497–520.
 */

// glpk.js (GPL-3.0) was rejected for MIT-bundle compatibility — see
// docs/architecture/dependency-audit.md.
import { solve, type Constraint } from 'yalps';

import type { FundingRule } from './scenario';
import { projectLane, type PrismProject } from '@/modules/projects/model';
import { cents, isFundable } from './scenario-engine';

/**
 * The ids of the fundable projects whose ECVs add to the most within `budget`; empty when none fits,
 * null when the solver stopped without an answer. A project with nothing left to spend costs the
 * budget nothing.
 */
export function optimizePortfolioExact(
  projects: readonly PrismProject[], budget: number, rules: readonly FundingRule[] = [],
): string[] | null {
  const candidates = projects.filter(isFundable);
  // Numeric columns keep the auxiliary variables separate even for imported project IDs.
  const columns = new Map<number, Record<string, number>>();
  const byId = new Map<string, Record<string, number>>();
  const constraints: Record<string, Constraint> = { cost: { max: cents(budget) } };
  for (const project of candidates) {
    const column = { cost: cents(project.financials.resourcesRemaining), ecv: project.financials.ecv };
    columns.set(columns.size, column);
    byId.set(project.id, column);
  }
  for (const [index, rule] of rules.entries()) {
    const key = 'rule' + index;
    if (rule.type === 'cap') {
      constraints[key] = { max: cents(rule.amount) };
      for (const project of candidates) {
        if (projectLane(project) === rule.lane) byId.get(project.id)![key] = cents(project.financials.resourcesRemaining);
      }
      continue;
    }
    const first = byId.get(rule.projectId);
    // An unavailable project cannot satisfy a requirement. All other rules with an absent
    // left side are vacuously true. An unavailable prerequisite disables its dependent.
    if (!first) {
      if (rule.type === 'must') return null;
      continue;
    }
    if (rule.type === 'must' || rule.type === 'exclude') {
      first[key] = 1;
      constraints[key] = { equal: rule.type === 'must' ? 1 : 0 };
      continue;
    }
    const second = byId.get(rule.otherId);
    if (rule.type === 'requires') {
      first[key] = 1;
      if (second) second[key] = -1;
      constraints[key] = { max: 0 };
    } else if (second && rule.type === 'incompatible') {
      first[key] = second[key] = 1;
      constraints[key] = { max: 1 };
    } else if (second && rule.type === 'joint') {
      // z = x AND y: z <= x, z <= y and x + y - z <= 1. The last bound is
      // essential for a negative adjustment (otherwise the solver could skip it).
      const x = key + 'x';
      const y = key + 'y';
      first[x] = second[y] = -1;
      first[key] = second[key] = 1;
      columns.set(columns.size, { ecv: rule.amount, [x]: 1, [y]: 1, [key]: -1 });
      constraints[x] = constraints[y] = { max: 0 };
      constraints[key] = { max: 1 };
    }
  }
  // A tolerance of 1e-8 can forgive a cent on a multimillion-dollar project.
  const result = solve<number, string>({
    direction: 'maximize', objective: 'ecv', constraints, variables: columns, binaries: true,
  }, { precision: 1e-12, timeout: 2000 });
  if (result.status !== 'optimal') return null;
  const funded: string[] = [];
  const totals: Record<string, number> = {};
  for (const [key, value] of result.variables) {
    if (value <= 0.5) continue;
    if (key < candidates.length) funded.push(candidates[key]!.id);
    for (const [name, coefficient] of Object.entries(columns.get(key)!)) {
      totals[name] = (totals[name] ?? 0) + coefficient;
    }
  }
  // Verify every bound on whole projects and whole cents before replacing the draft.
  for (const [key, { min, max, equal }] of Object.entries(constraints)) {
    const value = totals[key] ?? 0;
    if ((equal !== undefined && value !== equal) || (max !== undefined && value > max) ||
        (min !== undefined && value < min)) return null;
  }
  return funded;
}
