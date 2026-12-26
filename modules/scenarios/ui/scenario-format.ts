import type { OptimizerSettings, ScenarioResult } from '@/modules/scenarios/model/scenario';
import { formatCurrencyShort } from '@/shared/lib/format-utils';

export const METHOD_LABELS: Record<OptimizerSettings['method'], string> = {
  pi: 'Rank by PI (Cooper)',
  exact: 'Highest total ECV (exact)',
};

// A cent can change which project fits. Abbreviated millions hide that boundary.
export const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format;

export function moneyChange(value: number, compact = false) {
  const rounded = Math.round(Math.abs(value) * 100) / 100;
  const sign = rounded === 0 ? '' : value < 0 ? '-' : '+';
  return sign + (compact ? formatCurrencyShort(rounded) : dollars(rounded));
}

/** An empty selection totals zero. One containing only unavailable figures has no total to show. */
export const hasEcv = (result: ScenarioResult) => result.projectCount === 0 || result.projectsWithoutEcv < result.projectCount;
export const hasDollars = (result: ScenarioResult) => result.projectCount === 0 || result.totalResources > 0 ||
  result.projectsInPersonDays + result.projectsMissingCosts < result.projectCount;

export function costWarning({ projectsMissingCosts: count }: ScenarioResult) {
  return count > 0 ? `Costs are incomplete for ${count} ${count === 1 ? 'project' : 'projects'}. Cost and ECV use entered figures only.` : '';
}
