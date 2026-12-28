import { STAGE_COSTS, costsAhead, enteredCost, isOverEstimate, unconfirmedEcvInputs, ecvInputs } from '@/modules/financials/model';
import { deriveFinancials, ecvGate, isActiveProject, missingCosts, type PrismProject } from '@/modules/projects/model';
import { PortfolioSnapshotSchema, type PortfolioSnapshot, type SnapshotItem, type SnapshotBudget } from './snapshot-schema';

function capture(project: PrismProject): SnapshotItem {
  const { id, name, stage, status } = project;
  const gate = ecvGate(project);
  const f = deriveFinancials(project);
  const ahead = costsAhead(f, gate);
  const missing = missingCosts(project);
  const unit = f.resourcesRemainingUnit;
  const pending = f.ecv === null ? [] : unconfirmedEcvInputs(f, gate);
  const warnings = [
    ...(missing ? [missing] : []),
    ...(isOverEstimate(f, stage) ? ['Spending above estimate'] : []),
    ...(pending.length ? ['Unconfirmed 50% for ' + pending.join(', ')] : []),
  ];
  return {
    id, name, stage, status, gate, unit, warnings,
    inputs: { ...ecvInputs(f, gate) },
    ecv: missing ? null : f.ecv,
    remaining: missing && unit === 'dollars' ? null : f.resourcesRemaining,
    budgets: STAGE_COSTS.map(({ name, stage: step, field, lastGate }) => {
      const estimate = enteredCost(f, field);
      const remaining = stage === 'post-launch' || gate > lastGate ? 0 : estimate === null ? null : ahead[field];
      return {
        stage: name, plan: f.plannedCostByStage?.[step] ?? null,
        estimate, spent: f.actualCostByStage?.[step] ?? null, remaining,
      };
    }),
  };
}

export function capturePortfolio(projects: readonly PrismProject[], label: string, id: string, capturedAt: string) {
  return PortfolioSnapshotSchema.parse({ id, label, capturedAt, items: projects.filter(isActiveProject).map(capture) });
}

export function planVariance({ estimate, plan }: SnapshotBudget) {
  return estimate === null || plan === null ? null : estimate - plan;
}

export function snapshotTotals(snapshot: PortfolioSnapshot) {
  const valued = snapshot.items.filter((item) => item.ecv !== null);
  return {
    value: valued.length ? valued.reduce((sum, x) => sum + (x.ecv ?? 0), 0) : null,
    valued: valued.length,
    provisional: valued.filter((x) => x.warnings.length > 0).length,
  };
}

/** Match on stable ids. A revision is worth surfacing even when its effect on ECV is zero. */
export function comparePortfolios(before: PortfolioSnapshot, after: PortfolioSnapshot) {
  const previous = new Map(before.items.map((x) => [x.id, x]));
  const current = new Map(after.items.map((x) => [x.id, x]));
  const ids = new Set([...previous.keys(), ...current.keys()]);
  const changes = Array.from(ids, (id) => {
    const a = previous.get(id);
    const b = current.get(id);
    const delta = a?.ecv == null || b?.ecv == null ? null : b.ecv - a.ecv;
    const comparable = delta !== null && a?.warnings.length === 0 && b?.warnings.length === 0;
    const revisions = (b?.budgets ?? []).flatMap((next) => {
      const prior = a?.budgets.find((row) => row.stage === next.stage);
      if (!prior || (prior.plan === next.plan && prior.estimate === next.estimate &&
        prior.spent === next.spent && prior.remaining === next.remaining)) return [];
      return [{ prior, next, was: planVariance(prior), now: planVariance(next) }];
    });
    return { id, before: a, after: b, delta, comparable, revisions };
  });
  const paired = changes.filter((row) => row.comparable);
  return {
    changes, comparable: paired.length,
    added: changes.filter((c) => !c.before).length,
    removed: changes.filter((c) => !c.after).length,
    ecvChange: paired.length ? paired.reduce((sum, c) => sum + (c.delta ?? 0), 0) : null,
  };
}

/** The timeline needs totals for all dates and the project rows for at most two. */
export function snapshotSummary(snapshot: PortfolioSnapshot) {
  const { id, label, capturedAt, items } = snapshot;
  return { id, label, capturedAt, count: items.length, ...snapshotTotals(snapshot) };
}
