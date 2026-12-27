import { ecvInputs, probabilitySensitivity, unconfirmedEcvInputs } from '@/modules/financials/model';
import { ecvGate, isActiveProject, missingCosts, noRank, projectLane, type PrismProject } from '@/modules/projects/model';
import type { FundingRule, OptimizerSettings, RunInput } from './scenario';
import { cents, countsDollars, isFundable, scenarioDecisions } from './scenario-engine';

export function runInputs(projects: readonly PrismProject[], includedIds: readonly string[]): RunInput[] {
  const included = new Set(includedIds);
  return projects.filter(isActiveProject).map((p) => {
    const gate = ecvGate(p);
    const f = p.financials;
    return {
      id: p.id, name: p.name, gate, lane: projectLane(p), status: p.status,
      included: included.has(p.id), blocked: noRank(p)?.reason ?? null,
      cost: f.resourcesRemaining, unit: f.resourcesRemainingUnit, ecv: f.ecv,
      formula: ecvInputs(f, gate),
      unconfirmed: f.ecv === null ? [] : unconfirmedEcvInputs(f, gate),
    };
  });
}

/** Compare decision inputs independently of the name or time someone last edited a note. */
export function changedInputs(run: OptimizerSettings, projects: readonly PrismProject[]): string[] {
  if (!run.inputs) return [];
  const previous = new Map(run.inputs.map((input) => [input.id, input]));
  const changes: string[] = [];
  for (const now of runInputs(projects, [])) {
    const before = previous.get(now.id);
    if (!before || before.gate !== now.gate || before.lane !== now.lane || before.status !== now.status ||
      before.cost !== now.cost || before.unit !== now.unit || before.blocked !== now.blocked || before.ecv !== now.ecv ||
      Object.entries(before.formula).some(([key, value]) => now.formula[key as keyof RunInput['formula']] !== value) ||
      before.unconfirmed.join() !== now.unconfirmed.join()) changes.push(now.name);
    previous.delete(now.id);
  }
  return [...changes, ...Array.from(previous.values(), (input) => input.name)];
}

export function selectionDiffers(run: OptimizerSettings, ids: string[]): boolean {
  const selected = new Set(ids);
  return !!run.inputs && (run.inputs.some((input) => input.included !== selected.has(input.id)) ||
    run.inputs.filter((input) => input.included).length !== selected.size);
}

export function appliedAdjustments(rules: readonly FundingRule[], projects: readonly PrismProject[], ids: string[]) {
  const selected = new Set(ids);
  const eligible = new Set(projects.filter((p) => selected.has(p.id) && isFundable(p)).map((p) => p.id));
  return rules.filter((rule): rule is Extract<FundingRule, { type: 'joint' }> =>
    rule.type === 'joint' && eligible.has(rule.projectId) && eligible.has(rule.otherId));
}

export function unvaluedExposure(projects: readonly PrismProject[], ids: readonly string[]) {
  const outside = scenarioDecisions(projects, ids).filter((row) => row.decision === 'not-valued');
  let cost: number | null = null;
  let days = 0;
  let incomplete = 0;
  for (const { project } of outside) {
    if (!countsDollars(project)) {
      days += project.financials.resourcesRemaining;
      continue;
    }
    const missing = missingCosts(project);
    if (missing) incomplete++;
    if (!missing || project.financials.resourcesRemaining > 0) {
      cost = (cost ?? 0) + cents(project.financials.resourcesRemaining);
    }
  }
  return { count: outside.length, dollars: cost === null ? null : cost / 100, days, incomplete };
}

/**
 * Hold both sets and all other inputs fixed. A removed project's contribution
 * to current minus reference has the opposite sign.
 * @see Cooper (2023), Expected Commercial Value for New-Product Project Valuation, Appendix B.
 */
export function probabilityTests(added: PrismProject[], removed: PrismProject[], delta: number) {
  function test(project: PrismProject, sign: number) {
    const f = project.financials;
    const gate = ecvGate(project);
    if (f.ecv === null) return [];
    const unconfirmed = unconfirmedEcvInputs(f, gate);
    return probabilitySensitivity(f, gate).map(({ symbol: label, current: probability, slope: effect }) => {
      const slope = sign * effect;
      const crossing = probability - delta / slope;
      const low = Math.max(0, probability - 0.05);
      const high = Math.min(1, probability + 0.05);
      const lowDelta = delta + slope * (low - probability);
      const highDelta = delta + slope * (high - probability);
      return {
        project, label, probability, low, high, lowDelta, highDelta, unconfirmed: unconfirmed.includes(label),
        threshold: slope !== 0 && crossing >= 0 && crossing <= 1 ? crossing : null,
        flips: Math.min(lowDelta, highDelta) < 0 && Math.max(lowDelta, highDelta) > 0,
      };
    });
  }
  return [...added.flatMap((p) => test(p, 1)), ...removed.flatMap((p) => test(p, -1))]
    .sort((a, b) => Number(b.flips) - Number(a.flips) || Number(b.unconfirmed) - Number(a.unconfirmed) ||
      Math.abs(b.highDelta - b.lowDelta) - Math.abs(a.highDelta - a.lowDelta));
}
