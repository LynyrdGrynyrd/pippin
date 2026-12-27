'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Loader2, Undo2 } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/shared/ui/card';
import { Button } from '@/shared/ui/button';
import { MoneyInput } from '@/shared/components/MoneyInput';
import { Label } from '@/shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { CitationLink } from '@/shared/components/CitationLink';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { FieldError } from '@/shared/components/FieldError';
import { FundingRules } from './FundingRules';
import { runInputs } from '@/modules/scenarios/model/funding-analysis';
import { BudgetSchema, type FundingRule, type OptimizerSettings, type ScenarioResult } from '@/modules/scenarios/model/scenario';
import {
  calculateScenarioResult,
  cents,
  isFundable,
  leftOutReason,
  optimizePortfolio,
} from '@/modules/scenarios/model/scenario-engine';
import type { PrismProject } from '@/modules/projects/model';
import { dollars, hasDollars, METHOD_LABELS } from './scenario-format';

type Method = OptimizerSettings['method'];

function balance(cost: number, budget: number) {
  const left = (cents(budget) - cents(cost)) / 100;
  return left < 0 ? `${dollars(-left)} over budget` : `${dollars(left)} left`;
}

const METHOD_CITATION = [
  {
    source: 'Cooper & Sommer (2023) "Dynamic Portfolio Management for New Product Development" RTM 66(3)',
    note: 'Rank by PI and fund from the top until the resources run out',
  },
  {
    source: 'Lorie & Savage (1955) "Three Problems in Rationing Capital" Journal of Business 28(4)',
    note: 'Why ranking can miss the best set when a project is funded whole or not at all',
  },
];

interface Funding {
  budget: number;
  settings: OptimizerSettings;
  /** The selection this run set; the result shows for as long as it is the one on the page. */
  funded: string[];
  /** The selection it replaced, for Undo. */
  before: string[];
  beforeOptimizer: OptimizerSettings | undefined;
  /** With the exact method: how much more ECV its set holds than ranking by PI funds. */
  gain: number | null;
  /** The projects' versions it was worked out from (`versionsOf`): once one moves, the answer goes. */
  madeFrom: string;
}

type Attempt =
  | { kind: 'running' }
  | { kind: 'failed'; message: string }
  | { kind: 'nothing'; message: string; madeFrom: string };

interface BudgetOptimizerCardProps {
  /** The open projects, the ones a budget can fund. */
  projects: PrismProject[];
  includedIds: string[];
  /** The budget as typed; the page holds it, since the scenario's cost is read against it. */
  budget: string;
  onBudgetChange: (budget: string) => void;
  optimizer?: OptimizerSettings | undefined;
  manualOverride?: boolean;
  onPendingChange?: (pending: boolean) => void;
  onRunningChange?: (running: boolean) => void;
  onSelect: (ids: string[], optimizer?: OptimizerSettings) => void;
}

/** A positive budget in dollars and cents, or null. */
export function parseBudget(budget: string): number | null {
  return budget.trim() ? BudgetSchema.safeParse(Number(budget)).data ?? null : null;
}

const versionsOf = (projects: PrismProject[]) => projects.map(({ id, updatedAt }) => `${id} ${updatedAt}`).join();

/** Why no project can be funded at `budget`, or null when one can. */
function nothingToFund(projects: PrismProject[], budget: number): string | null {
  if (projects.length === 0) return 'No open projects to fund.';
  const costs = projects.filter(isFundable).map((p) => p.financials.resourcesRemaining);
  if (costs.length === 0) return 'Nothing to fund at any budget.';
  const cheapest = Math.min(...costs);
  return cents(cheapest) > cents(budget)
    ? `Nothing fits ${dollars(budget)}: the cheapest project worth funding costs ${dollars(cheapest)}.`
    : null;
}

export function BudgetOptimizerCard({ projects, includedIds, budget, optimizer, onBudgetChange, onSelect, onRunningChange, onPendingChange, manualOverride }: BudgetOptimizerCardProps) {
  const [excludeOnHold, setExcludeOnHold] = useState(!!optimizer?.excludeOnHold);
  const [rules, setRules] = useState<FundingRule[]>(optimizer?.rules ?? []);
  const holdCount = projects.filter((p) => p.status === 'on-hold').length;
  const [method, setMethod] = useState<Method>(rules.length ? 'exact' : optimizer?.method ?? 'pi');
  // Run pressed without a budget it can use: the error shows even on an empty box.
  const [runTried, setRunTried] = useState(false);
  // A failed attempt leaves the selection, and therefore the Undo that goes with it, alone.
  const [funding, setFunding] = useState<Funding | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const budgetRef = useRef<HTMLInputElement>(null);
  const runRef = useRef<HTMLButtonElement>(null);

  const amount = parseBudget(budget);
  const budgetError = (budget !== '' || runTried) && amount === null;
  const running = attempt?.kind === 'running';
  useLayoutEffect(() => onRunningChange?.(running), [onRunningChange, running]);
  const pending = (!!optimizer && (excludeOnHold || rules.length > 0) && (optimizer.budget !== amount || optimizer.method !== method)) ||
    excludeOnHold !== !!optimizer?.excludeOnHold ||
    JSON.stringify(rules) !== JSON.stringify(optimizer?.rules ?? []);
  useLayoutEffect(() => onPendingChange?.(pending), [onPendingChange, pending]);
  const versions = versionsOf(projects);
  const result = funding?.funded === includedIds && funding.madeFrom === versions ? funding : null;
  const selection = result || optimizer ? calculateScenarioResult(projects, includedIds) : null;
  const cost = selection?.totalResources ?? 0;
  // Loading the exact solver can take longer than a user takes to edit the draft or switch scenarios.
  const revision = useRef(0);
  useLayoutEffect(() => () => {
    revision.current++;
  }, [versions, includedIds, budget, method, rules, excludeOnHold]);

  async function handleRun() {
    if (amount === null) {
      setRunTried(true);
      budgetRef.current?.focus();
      return;
    }
    if (running) return;
    const madeFrom = versions;
    const pool = projects.filter((p) => !excludeOnHold || p.status !== 'on-hold');
    const settings = { budget: amount, method, ...(excludeOnHold && { excludeOnHold }), ...(rules.length && { rules }) };
    for (const rule of rules) {
      if (rule.type !== 'must') continue;
      const project = pool.find((p) => p.id === rule.projectId);
      const name = project?.name ?? projects.find((p) => p.id === rule.projectId)?.name ??
        optimizer?.inputs?.find((p) => p.id === rule.projectId)?.name ?? rule.projectId;
      if (!project || !isFundable(project) || rules.some((r) => r.type === 'exclude' && r.projectId === rule.projectId)) {
        setAttempt({ kind: 'failed', message: `Cannot fund ${name}. This required project is unavailable, excluded or ineligible. Review its rule.` });
        return;
      }
    }
    const nothing = nothingToFund(pool, amount);
    if (nothing !== null) {
      setAttempt({ kind: 'nothing', message: nothing, madeFrom });
      return;
    }
    const byPi = optimizePortfolio(pool, amount);
    // A second run in a row keeps the first one's starting point: Undo goes back to the user's own selection.
    const before = result ? result.before : includedIds;
    const beforeOptimizer = result ? result.beforeOptimizer : optimizer;
    const fund = (funded: string[], gain: number | null) => {
      onSelect(funded, { ...settings, inputs: runInputs(projects, funded) });
      setFunding({ budget: amount, settings, funded, before, beforeOptimizer, gain, madeFrom });
      setAttempt(null);
    };
    if (method === 'pi') {
      fund(byPi, null);
      return;
    }
    setAttempt({ kind: 'running' });
    const started = revision.current;
    try {
      const { optimizePortfolioExact } = await import('@/modules/scenarios/model/optimizer-milp');
      // Yield a frame so the spinner paints before the solver blocks.
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (started !== revision.current) {
        setAttempt(null);
        return;
      }
      const exact = optimizePortfolioExact(pool, amount, rules);
      if (rules.length && !exact?.length) {
        setAttempt({ kind: 'failed', message: 'No funded set confirmed. Check conflicting rules, project eligibility and the budget. The selection has not changed.' });
        return;
      }
      if (exact === null) {
        setAttempt({ kind: 'failed', message: 'No exact answer found for these projects. The selection has not changed.' });
        return;
      }
      const worth = (ids: string[]) => calculateScenarioResult(projects, ids).totalEcv;
      fund(exact, rules.length ? null : worth(exact) - worth(byPi));
    } catch (error) {
      setAttempt(started === revision.current
        ? { kind: 'failed', message: `The optimizer failed: ${error instanceof Error ? error.message : 'unknown error'}` }
        : null);
    }
  }

  function handleUndo({ before, beforeOptimizer }: Funding) {
    onSelect(before, beforeOptimizer);
    setRules(beforeOptimizer?.rules ?? []);
    setExcludeOnHold(!!beforeOptimizer?.excludeOnHold);
    if (beforeOptimizer) {
      setMethod(beforeOptimizer.method);
      onBudgetChange(String(beforeOptimizer.budget));
    }
    setAttempt(null);
    setFunding(null);
    // Undo goes with the result: the focus moves to Run, which stays.
    runRef.current?.focus();
  }

  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader>
        <SectionHeader title="Fit a Budget" className="mb-0" />
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant={excludeOnHold ? 'secondary' : 'outline'} size="sm" className="h-auto max-w-full whitespace-normal"
              aria-pressed={excludeOnHold} onClick={() => setExcludeOnHold(!excludeOnHold)}>
              Exclude projects on hold ({holdCount}) · {excludeOnHold ? 'On' : 'Off'}
            </Button>
          </div>
          <FundingRules projects={projects} rules={rules} run={optimizer} onChange={(next) => {
            setRules(next);
            if (next.length) setMethod('exact');
          }} />
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="optimizer-budget" className="text-xs">Budget ($)</Label>
              <MoneyInput
                id="optimizer-budget"
                ref={budgetRef}
                value={budget}
                onChange={(value) => onBudgetChange(String(value))}
                onKeyDown={(event) => event.key === 'Enter' && void handleRun()}
                className="h-9 w-40"
                aria-invalid={budgetError}
                aria-describedby={budgetError ? 'optimizer-budget-error' : undefined}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex items-center">
                <Label htmlFor="optimizer-method" className="text-xs">Method</Label>
                <CitationLink citations={METHOD_CITATION} />
              </div>
              <Select disabled={rules.length > 0} value={method} onValueChange={(value) => setMethod(value as Method)}>
                <SelectTrigger id="optimizer-method" className="relative z-10 h-9 w-60 max-w-full text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(METHOD_LABELS) as Method[]).map((m) => (
                    <SelectItem key={m} value={m}>{METHOD_LABELS[m]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* Busy, not disabled, while it runs: a disabled button drops the focus it holds. */}
            <Button
              ref={runRef}
              onClick={() => void handleRun()}
              aria-disabled={running || undefined}
              size="sm"
              className="h-9 gap-1.5 aria-disabled:opacity-50"
            >
              {running ? (
                <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowRight aria-hidden className="h-3.5 w-3.5" />
              )}
              Run
            </Button>
          </div>
          {budgetError && (
            <FieldError id="optimizer-budget-error">
              {Number(budget) > 0 ? 'Enter a budget in dollars and cents.' : 'Enter a budget above $0.'}
            </FieldError>
          )}
        </div>

        {/* Always on the page, so a screen reader hears each result as it lands. */}
        <div role="status">
          {(attempt?.kind === 'failed' || (attempt?.kind === 'nothing' && attempt.madeFrom === versions)) && (
            <div className="mt-4 flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
              <p className="flex items-start gap-1.5">
                <AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                {attempt.message}
              </p>
              {attempt.kind === 'nothing' && <LeftOut projects={projects} funded={[]} settings={{ budget: amount ?? 0, method, excludeOnHold, rules }} />}
            </div>
          )}
          {result && !running && (
            <div className="mt-4 flex flex-col gap-2 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{attempt && 'Last successful run · '}{fundedText(projects.length, cost, result)}</p>
                <Button variant="outline" size="sm" onClick={() => handleUndo(result)}>
                  <Undo2 aria-hidden className="mr-1 h-3.5 w-3.5" />
                  Undo
                </Button>
              </div>
              <p>{METHOD_LABELS[result.settings.method]} · {balance(cost, result.budget)}</p>
              {!attempt && <LeftOut projects={projects} funded={result.funded} settings={result.settings} />}
            </div>
          )}
          {!result && optimizer && selection && !running && !manualOverride && (
            <RunContext settings={optimizer} selection={selection} />
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** A saved selection is valued against today's projects. Only a fresh run can claim an optimum. */
function RunContext({ settings: { budget, method }, selection }: { settings: OptimizerSettings; selection: ScenarioResult }) {
  const cost = selection.totalResources;
  let current = `Current cost ${dollars(cost)} · ${balance(cost, budget)}.`;
  if (selection.projectsMissingCosts) current = 'Current costs are incomplete.';
  else if (!hasDollars(selection)) current = 'Current cost is in person-days.';
  return (
    <p className="mt-3 text-sm">
      Last run · {METHOD_LABELS[method]} · {dollars(budget)} budget.{' '}
      {current}
    </p>
  );
}

/** What fits and what the exact method gained on ranking by PI. */
function fundedText(count: number, cost: number, { funded, budget, gain }: Funding): string {
  const text = `Funds ${funded.length} of ${count} ${count === 1 ? 'project' : 'projects'} for ${dollars(cost)} of the ${dollars(budget)} budget.`;
  if (gain === null) return text;
  return `${text} ${gain > 0 ? `${dollars(gain)} more ECV than ranking by PI.` : 'Ranking by PI reaches the same ECV.'}`;
}

/** Every project the run did not fund, by name, under the reason: the ones only the budget left out come first. */
function LeftOut({ projects, funded, settings }: { projects: PrismProject[]; funded: readonly string[]; settings: OptimizerSettings }) {
  const included = new Set(funded);
  const left = projects.filter((p) => !included.has(p.id)).toSorted((a, b) => Number(isFundable(b)) - Number(isFundable(a)));
  const names = new Map<string, string[]>();
  for (const project of left) {
    const reason = settings.excludeOnHold && project.status === 'on-hold' ? 'Excluded on hold' :
      settings.rules?.some((r) => r.type === 'exclude' && r.projectId === project.id) ? 'Excluded by rule' :
      settings.rules?.length && isFundable(project) ? 'Outside the best set under these rules and budget' :
      leftOutReason(project);
    names.set(reason, [...(names.get(reason) ?? []), project.name]);
  }
  if (names.size === 0) return null;
  return (
    <dl className="flex flex-col gap-1">
      {Array.from(names, ([reason, named]) => (
        <div key={reason} className="flex flex-wrap gap-x-1.5">
          <dt className="text-muted-foreground">{reason}:</dt>
          <dd className="wrap-anywhere">{named.length <= 10 ? named.join(', ') : (
            <details><summary className="cursor-pointer underline">{named.length} projects</summary>{named.join(', ')}</details>
          )}</dd>
        </div>
      ))}
    </dl>
  );
}
