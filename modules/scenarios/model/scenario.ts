import * as z from '@/shared/lib/zod';
import { PROJECT_LANES, type PrismProject } from '@/modules/projects/model';

export const BudgetSchema = z.number().positive().multipleOf(0.01);

const projectId = z.string().min(1);
const pair = { projectId, otherId: projectId };
export const FundingRuleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('must'), projectId }),
  z.object({ type: z.literal('exclude'), projectId }),
  z.object({ type: z.literal('requires'), ...pair }),
  z.object({ type: z.literal('incompatible'), ...pair }),
  z.object({ type: z.literal('cap'), lane: z.enum(PROJECT_LANES), amount: BudgetSchema }),
  z.object({
    type: z.literal('joint'), ...pair,
    amount: z.number().multipleOf(0.01).refine((value) => value !== 0),
    reason: z.string().trim().min(1).max(300),
  }),
]).refine((rule) => !('otherId' in rule) || rule.otherId !== rule.projectId);
export type FundingRule = z.output<typeof FundingRuleSchema>;

// Store the pool as well as the winners. A change to a runner-up can reverse the choice.
const RunInputSchema = z.object({
  id: z.string(), name: z.string(), status: z.string(), lane: z.enum(PROJECT_LANES),
  included: z.boolean(), gate: z.number(), blocked: z.string().nullable(),
  cost: z.number(), unit: z.enum(['dollars', 'person-days']), ecv: z.number().nullable(),
  formula: z.object({
    s: z.number(), pc: z.number(), pd: z.number(), pv: z.number(), pf: z.number(),
    c: z.number(), v: z.number(), d: z.number(), f: z.number(),
  }),
  unconfirmed: z.array(z.string()),
});
export type RunInput = z.output<typeof RunInputSchema>;

const OptimizerSettingsSchema = z.object({
  budget: BudgetSchema,
  method: z.enum(['pi', 'exact']),
  excludeOnHold: z.boolean().exactOptional(),
  rules: z.array(FundingRuleSchema).max(50).exactOptional(),
  inputs: z.array(RunInputSchema).exactOptional(),
});
export type OptimizerSettings = z.output<typeof OptimizerSettingsSchema>;

export const ScenarioSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(200),
  /** Project IDs included in this scenario. */
  includedProjectIds: z.array(z.string()),
  /** The run that selected the projects. A manual selection has no run. */
  optimizer: OptimizerSettingsSchema.exactOptional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Scenario = z.infer<typeof ScenarioSchema>;

/** A scenario's totals, computed from the projects it includes; never stored. */
export interface ScenarioResult {
  /** Aggregate ECV of included projects. */
  totalEcv: number;
  /** Dollars still to be spent on the included projects. */
  totalResources: number;
  /** Portfolio-level PI: total ECV / resources remaining, over the included projects with an ECV. */
  portfolioPi: number | null;
  /** Number of active projects in scenario. */
  projectCount: number;
  /** Included projects with no ECV (Gate 1, AI adoption), which the portfolio PI leaves out. */
  projectsWithoutEcv: number;
  /** Included projects that count their resources in person-days, which totalResources and the portfolio PI leave out. */
  projectsInPersonDays: number;
  /** Dollar projects whose remaining costs include at least one blank estimate. */
  projectsMissingCosts: number;
  /** Included projects with a stored fuzzy pay-off. */
  projectsWithPayoff: number;
  /** Over those projects: their option values added, their success factors averaged. */
  aggregateRov: number | null;
  meanSuccessFactor: number | null;
}

/** How a scenario's totals differ from the baseline's. */
export interface ScenarioDelta {
  deltaEcv: number;
  deltaPi: number | null;
  deltaProjectCount: number;
  deltaResources: number;
  deltaRov: number | null;
}

/** What a scenario asks of one project. */
export interface ScenarioDecision {
  project: PrismProject;
  /** `not-valued`: left out, but nobody can say yet what it is worth, so leaving it out is no verdict. */
  decision: 'fund' | 'hold' | 'not-valued';
  /** Whether it changes where the project stands: funding one on hold, or holding one that runs. */
  changes: boolean;
  /** Why its value cannot be compared (`noRank`), or null when it can. */
  notValued: string | null;
}
