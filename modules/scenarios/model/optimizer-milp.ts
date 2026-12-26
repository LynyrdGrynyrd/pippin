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
import { solve } from 'yalps';

import type { PrismProject } from '@/modules/projects/model';
import { cents, isFundable } from './scenario-engine';

/**
 * The ids of the fundable projects whose ECVs add to the most within `budget`; empty when none fits,
 * null when the solver stopped without an answer. A project with nothing left to spend costs the
 * budget nothing.
 */
export function optimizePortfolioExact(projects: readonly PrismProject[], budget: number): string[] | null {
  const limit = cents(budget);
  const variables = Object.fromEntries(
    projects.filter(isFundable).map((p) => [p.id, { ecv: p.financials.ecv, cost: cents(p.financials.resourcesRemaining) }]),
  );
  // YALPS treats a fraction within 1e-8 of a whole project as whole by default.
  // On a multimillion-dollar project that can forgive a cent over budget.
  const result = solve({
    direction: 'maximize',
    objective: 'ecv',
    constraints: { cost: { max: limit } },
    variables,
    binaries: true,
  }, { precision: 1e-12 });
  if (result.status !== 'optimal') return null;
  const funded = result.variables.filter(([, value]) => value > 0.5).map(([id]) => id);
  const spent = funded.reduce((sum, id) => sum + variables[id]!.cost, 0);
  return spent <= limit ? funded : null;
}
