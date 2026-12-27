import { calculateEcvForGate, ecvInputs } from './financial-calculator';
import { GROUP_PROBABILITIES, type EstimatedProbability } from './group-estimate';
import type { ProjectFinancials } from './project-financials';

type Entries = NonNullable<ProjectFinancials['probabilityEntries']>;

export function probabilityPatch(financials: ProjectFinancials, entries: Entries, at = new Date().toISOString()) {
  return { ...entries, probabilitiesSetAt: at, probabilityEntries: { ...financials.probabilityEntries, ...entries } };
}

const lastGate = { pf: 2, pd: 3, pv: 4, pc: 5 };
const applicable = (gate: number) =>
  (Object.keys(lastGate) as EstimatedProbability[]).filter((key) => gate >= 2 && gate <= lastGate[key]);

export function unconfirmedEcvInputs(financials: ProjectFinancials, gate: number): string[] {
  return applicable(gate).flatMap((key) => {
    const { field, symbol } = GROUP_PROBABILITIES[key];
    return financials[field] === 0.5 && financials.probabilityEntries?.[field] !== 0.5 ? [symbol] : [];
  });
}

/** Each gate's ECV is affine in any one probability holding all the others constant. */
export function probabilitySensitivity(financials: ProjectFinancials, gate: number) {
  const inputs = ecvInputs(financials, gate);
  return applicable(gate).map((key) => {
    const at = (value: number) => calculateEcvForGate(gate, { ...inputs, [key]: value })!;
    const zero = at(0);
    const slope = at(1) - zero;
    const threshold = slope === 0 ? null : -zero / slope;
    const current = inputs[key];
    return {
      symbol: GROUP_PROBABILITIES[key].symbol, current, slope,
      low: at(Math.max(0, current - 0.05)), high: at(Math.min(1, current + 0.05)),
      breakEven: threshold !== null && threshold >= 0 && threshold <= 1 ? threshold : null,
      range: slope === 0 && zero === 0 ? 'Always zero' : zero > 0 ? 'Always positive' : 'Always negative',
    };
  });
}
