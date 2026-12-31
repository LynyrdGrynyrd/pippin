/** Run in each checkout, never against an operator's data. Send results to the parent in memory. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { DEMO_SETS, type DemoSet } from '@/composition/demo/demo-sets';
import {
  getProject, listGateReviews, listProjects, listRisks, portfolioSummary, settled,
  ProjectAnswerSchema, ProjectsAnswerSchema, ReviewsAnswerSchema, RisksAnswerSchema, SummaryAnswerSchema,
} from '@/composition/mcp/portfolio-answers';
import {
  chanceOfGain, chanceOfLoss, chanceOfSuccess, costsAhead, ecvOutcomes, ecvSensitivity, probabilitySensitivity,
} from '@/modules/financials/model';
import { runMonteCarloEcv } from '@/modules/financials/model/monte-carlo';
import { gateSnapshot } from '@/modules/gates/model/decision-outcome';
import { monitorProject } from '@/modules/gates/model/gate-monitor';
import { compareStage, stageRecords } from '@/modules/gates/model/stage-record';
import { portfolioAnalytics } from '@/modules/portfolio/model';
import { detectGridlock } from '@/modules/portfolio/model/gridlock';
import { buildNewnessMatrixPoints, summarizeRiskDistribution } from '@/modules/portfolio/model/newness-matrix';
import { calculatePortfolioNpvi } from '@/modules/portfolio/model/npvi';
import {
  buildEcvTimeSeries, calculateEcvByEndMarket, generateBubbleChartData, generatePortfolioKpis, rankByProductivityIndex,
} from '@/modules/portfolio/model/portfolio-analytics';
import { calculateProjectedPortfolioNpvi } from '@/modules/portfolio/model/portfolio-projected-npvi';
import { capturePortfolio, snapshotTotals } from '@/modules/portfolio/model/portfolio-snapshot';
import { calculateRdMetrics, spentShareOfRevenue } from '@/modules/portfolio/model/rd-metrics';
import { rankCriteriaByImpact } from '@/modules/prism/model';
import { ecvGate, type PrismProject } from '@/modules/projects/model';
import { calculatePortfolioTtm, calculateProjectTtm } from '@/modules/projects/model/time-to-market';
import { runInputs, unvaluedExposure } from '@/modules/scenarios/model/funding-analysis';
import { optimizePortfolioExact } from '@/modules/scenarios/model/optimizer-milp';
import { calculateScenarioResult, compareScenarios, optimizePortfolio } from '@/modules/scenarios/model/scenario-engine';
import {
  calculateBucketAllocation, calculateOkrCoverage, calculatePortfolioBalance, objectiveProgress,
  sparkGatekeeperMeans, sparkTotal, vbsGatekeeperMeans, vbsTotal,
} from '@/modules/strategy/model';

const day = '2027-01-01';
const capturedAt = day + 'T00:00:00.000Z';

function simulation(project: PrismProject) {
  const f = project.financials;
  if (f.ecv === null) return null;
  // The simulator draws from Math.random. Give both versions the same stream only for this call.
  const random = Math.random;
  let state = 314159;
  try {
    Math.random = () => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const range = (mode: number) => ({ type: 'triangular' as const, min: 0, mode, max: 1 });
    const { computedAt: _timestamp, ...results } = runMonteCarloEcv(ecvGate(project), f, {
      iterations: 1000,
      pcDistribution: range(f.probabilityCommercialSuccess), pdDistribution: range(f.probabilityDevelopmentSuccess),
      pvDistribution: range(f.probabilityValidationSuccess), pfDistribution: range(f.probabilityFeasibilitySuccess),
      saleValueDistribution: { type: 'uniform', min: f.pv - 1000, max: f.pv + 1000 },
    });
    return results;
  } finally {
    Math.random = random;
  }
}

function funding(projects: PrismProject[]) {
  const all = projects.map((p) => p.id);
  const baseline = calculateScenarioResult(projects, all);
  const scenario = (ids: string[]) => {
    const result = calculateScenarioResult(projects, ids);
    return { ids, result, delta: compareScenarios(baseline, result), outside: unvaluedExposure(projects, ids) };
  };
  const budgets = [0, 500_000, 2_000_000, 10_000_000].map((budget) => {
    const exact = optimizePortfolioExact(projects, budget);
    assert(exact, 'The exact optimizer did not return a selection');
    return { budget, ranked: scenario(optimizePortfolio(projects, budget)), exact: scenario(exact) };
  });
  return { all: scenario(all), inputs: runInputs(projects, all), budgets };
}

function figures(demo: DemoSet) {
  const { portfolio, ideas, gateReviews, objectives, scorecards } = demo;
  const { settings } = portfolio;
  const { portfolioRevenue, gridlockThreshold } = portfolioAnalytics(settings);
  const data = settled(demo);
  const { projects } = data;
  const byId = <T>(read: (project: PrismProject) => T) => Object.fromEntries(projects.map((project) => [project.id, read(project)]));
  const stages = stageRecords(projects, gateReviews, []);
  const snapshot = capturePortfolio(projects, 'Comparison', 'snapshot', capturedAt);
  const time = calculatePortfolioTtm(projects);
  return {
    api: {
      summary: SummaryAnswerSchema.parse(portfolioSummary(data)),
      projects: ProjectsAnswerSchema.parse(listProjects(data, {})),
      details: byId((p) => ProjectAnswerSchema.parse(getProject(data, p.id))),
      reviews: ReviewsAnswerSchema.parse(listGateReviews(data)),
      risks: RisksAnswerSchema.parse(listRisks(data)),
    },
    projects: byId((p) => {
      const f = p.financials;
      const gate = ecvGate(p);
      const outcomes = ecvOutcomes(f, gate);
      const sensitivity = ecvSensitivity(f, gate);
      return {
        project: p,
        costs: costsAhead(f, gate),
        outcomes, gain: outcomes && chanceOfGain(outcomes), loss: outcomes && chanceOfLoss(outcomes),
        success: outcomes && chanceOfSuccess(f, gate),
        sensitivity: sensitivity && {
          pc: sensitivity.breakEvenPc, payoff: sensitivity.breakEvenPayoff,
          yearLater: sensitivity.ecvAfterYearsWait(1), chances: probabilitySensitivity(f, gate),
        },
        impacts: p.prismEvaluations.map((e) => rankCriteriaByImpact(e.calculations.mainScores)),
        time: calculateProjectTtm(p),
        snapshot: gateSnapshot(p, capturedAt, settings.psModel),
        monitor: monitorProject(p, gateReviews, day, scorecards),
        history: buildEcvTimeSeries(gateReviews.filter((r) => r.projectId === p.id)),
      };
    }),
    portfolio: {
      kpis: generatePortfolioKpis(projects, ideas),
      ranks: rankByProductivityIndex(projects),
      bubbles: generateBubbleChartData(projects),
      markets: calculateEcvByEndMarket(projects),
      risks: summarizeRiskDistribution(projects),
      matrix: buildNewnessMatrixPoints(projects),
      metrics: calculateRdMetrics(projects, gateReviews, day),
      spent: spentShareOfRevenue(projects, portfolioRevenue),
      gridlock: detectGridlock(projects, gridlockThreshold),
      time: { ...time, upcomingLaunches: time.upcomingLaunches.map((p) => p.id) },
      npvi: calculatePortfolioNpvi(projects, portfolioRevenue, settings.npviLookbackYears, [], new Date(day)),
      projected: calculateProjectedPortfolioNpvi(projects, portfolioRevenue, settings.npviLookbackYears, new Date(day)),
      buckets: calculateBucketAllocation(projects, settings.strategicBuckets),
      balance: calculatePortfolioBalance(projects, settings.strategicBuckets),
      coverage: calculateOkrCoverage(projects, objectives),
      progress: objectives.map(objectiveProgress),
      scores: scorecards.map(({ id, raters, kind }) => {
        const spark = kind === 'spark-2025';
        const means = spark ? sparkGatekeeperMeans(raters) : vbsGatekeeperMeans(raters);
        return { id, means, total: spark ? sparkTotal(means) : vbsTotal(means) };
      }),
      snapshot, totals: snapshotTotals(snapshot),
      stages, comparisons: stages.map(compareStage),
    },
    funding: funding(projects),
    simulation: byId(simulation),
  };
}

assert(process.send);
const resolve = createRequire(join(process.cwd(), 'package.json')).resolve;
for (const specifier of ['@/composition/demo/demo-sets', '@/modules/financials/model', '@/composition/mcp/portfolio-answers']) {
  assert(resolve(specifier).startsWith(process.cwd() + '/'), 'Resolved outside the intended checkout');
}
process.send(Object.fromEntries(DEMO_SETS.map((demo) => [demo.id, figures(demo)])));
