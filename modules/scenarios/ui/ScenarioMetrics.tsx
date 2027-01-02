'use client';

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import { calculateScenarioResult, compareScenarios, countsDollars } from '@/modules/scenarios/model/scenario-engine';
import { Card, CardContent, CardHeader } from '@/shared/ui/card';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { KpiCard } from '@/shared/components/KpiCard';
import { portfolioCapexOpexAhead } from '@/modules/financials/model';
import { ecvGate, isActiveProject, isProductProject, VALUES_ASSUME_NOW, type PrismProject } from '@/modules/projects/model';
import { formatCurrencyShort, formatPercent, NO_VALUE } from '@/shared/lib/format-utils';
import type { ScenarioResult } from '@/modules/scenarios/model/scenario';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { costWarning, hasDollars, hasEcv, moneyChange } from './scenario-format';

const StrategicBucketsChart = dynamic(() => import('@/modules/strategy/ui/StrategicBucketsChart').then((mod) => mod.StrategicBucketsChart), {
  loading: () => <div className="h-[200px] animate-pulse rounded-md bg-muted/50" />,
});

/**
 * A change from the baseline, as the card's hint: an arrow and the signed value, never color alone.
 * More is better, except where it is neither good nor bad (`judged={false}`), as a cost is.
 */
function Delta({ text, change, judged = true }: { text: string; change: number; judged?: boolean }) {
  let Icon = Minus;
  let color = 'text-muted-foreground';
  if (change > 0) {
    Icon = TrendingUp;
    if (judged) color = 'text-success';
  } else if (change < 0) {
    Icon = TrendingDown;
    if (judged) color = 'text-destructive';
  }
  return (
    <span className="flex items-center gap-1 font-medium text-foreground">
      <Icon className={`h-3 w-3 shrink-0 ${color}`} aria-hidden="true" />
      {text}
    </span>
  );
}

interface ScenarioMetricsProps {
  includedProjectIds: string[];
  allProjects: PrismProject[];
  baseline?: ScenarioResult | null;
  /** The budget typed for the optimizer, which the cost is read against; null with none. */
  budget?: number | null;
}

export function ScenarioMetrics({
  includedProjectIds,
  allProjects,
  baseline,
  budget = null,
}: ScenarioMetricsProps) {
  const result = useMemo(
    () => calculateScenarioResult(allProjects, includedProjectIds),
    [allProjects, includedProjectIds],
  );

  const delta = useMemo(
    () => (baseline ? compareScenarios(baseline, result) : null),
    [baseline, result],
  );

  const overBudget = budget !== null && result.totalResources > budget;
  let budgetHint: string | undefined;
  if (budget !== null && hasDollars(result) && !result.projectsMissingCosts) {
    budgetHint = overBudget
      ? `${formatCurrencyShort(result.totalResources - budget)} over the ${formatCurrencyShort(budget)} budget`
      : `${Math.round((result.totalResources / budget) * 100)}% of the ${formatCurrencyShort(budget)} budget`;
  }
  const selected = new Set(includedProjectIds);
  const included = allProjects.filter((p) => selected.has(p.id) && isActiveProject(p));
  const inPersonDays = included.filter((p) => !countsDollars(p)).map((p) => p.name);
  // As the scenario has them: a project on hold that it funds runs again, so its cost counts.
  const funded = included.map((p) => (p.status === 'on-hold' ? { ...p, status: 'active' as const } : p));

  const capexSplit = portfolioCapexOpexAhead(
    funded.filter(countsDollars).map((p) => ({ financials: p.financials, gate: ecvGate(p) })),
  );

  const ecvDisplay = hasEcv(result) ? formatCurrencyShort(result.totalEcv) : NO_VALUE;

  const piDisplay = result.portfolioPi !== null ? result.portfolioPi.toFixed(2) : NO_VALUE;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <KpiCard
          title="Total ECV"
          value={ecvDisplay}
          tone="neutral"
          index={0}
          hint={delta && baseline && hasEcv(baseline) && hasEcv(result)
            ? <Delta text={moneyChange(delta.deltaEcv, true)} change={delta.deltaEcv} /> : undefined}
        />
        <KpiCard
          title="Portfolio PI"
          value={piDisplay}
          tone="neutral"
          index={1}
          hint={
            delta?.deltaPi != null ? (
              <Delta text={`${delta.deltaPi > 0 ? '+' : ''}${delta.deltaPi.toFixed(2)} PI`} change={delta.deltaPi} />
            ) : undefined
          }
        />
        <KpiCard
          title="Projects"
          value={String(result.projectCount)}
          tone="neutral"
          index={2}
          hint={
            delta ? (
              <Delta
                text={`${delta.deltaProjectCount > 0 ? '+' : ''}${delta.deltaProjectCount} ${Math.abs(delta.deltaProjectCount) === 1 ? 'project' : 'projects'}`}
                change={delta.deltaProjectCount}
                judged={false}
              />
            ) : undefined
          }
        />
        <KpiCard
          title="Cost Still Ahead"
          value={hasDollars(result) ? formatCurrencyShort(result.totalResources) : NO_VALUE}
          tone={overBudget ? 'warning' : 'neutral'}
          index={3}
          hint={
            delta && baseline && hasDollars(baseline) && hasDollars(result) ? (
              <>
                <Delta text={moneyChange(delta.deltaResources, true)} change={delta.deltaResources} judged={false} />
                {budgetHint}
              </>
            ) : (
              budgetHint
            )
          }
        />
      </div>
      {capexSplit.hasCapex && (
        <p className="text-xs text-muted-foreground tabular-nums">
          CapEx still ahead: {formatCurrencyShort(capexSplit.capexAhead)} · OpEx still ahead: {formatCurrencyShort(capexSplit.opexAhead)}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {result.projectsMissingCosts > 0 && `${costWarning(result)} `}
        {result.projectsWithoutEcv > 0 &&
          `Portfolio PI excludes ${result.projectsWithoutEcv} ${result.projectsWithoutEcv === 1 ? 'project' : 'projects'} without an ECV. `}
        {inPersonDays.length > 0 && `PI and cost exclude projects counted in person-days: ${inPersonDays.join(', ')}. `}
        {VALUES_ASSUME_NOW}
      </p>

      {result.aggregateRov !== null && (
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="pb-2 pt-4 px-4">
            <SectionHeader title="Fuzzy Pay-Off" className="mb-0" />
          </CardHeader>
          <CardContent className="px-4 pb-4 flex gap-4">
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Total Option Value</p>
              <p className="text-lg font-bold">
                {formatCurrencyShort(result.aggregateRov)}
              </p>
              {delta?.deltaRov != null && (
                <Delta text={moneyChange(delta.deltaRov, true)} change={delta.deltaRov} />
              )}
            </div>
            {result.meanSuccessFactor !== null && (
              <div>
                <p className="text-xs text-muted-foreground mb-0.5">Average Success Factor</p>
                <p className="text-lg font-bold">
                  {formatPercent(result.meanSuccessFactor * 100, 0)}
                </p>
              </div>
            )}
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Projects With a Range</p>
              <p className="text-lg font-bold">{`${result.projectsWithPayoff} of ${result.projectCount}`}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {funded.some(isProductProject) && (
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="pb-2 pt-4 px-4">
            <SectionHeader title="Strategic Buckets" className="mb-0" />
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <StrategicBucketsChart projects={funded} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
