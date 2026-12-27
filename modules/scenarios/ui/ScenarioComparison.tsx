import { useLayoutEffect, useMemo, useRef } from 'react';
import { ArrowRight, Minus, Plus } from 'lucide-react';
import { missingCosts, noEcvReason, type PrismProject } from '@/modules/projects/model';
import { ProjectStatusBadge } from '@/modules/projects/ui/ProjectStatusBadge';
import { calculateScenarioResult, compareScenarios, countsDollars, selectionChanges } from '@/modules/scenarios/model/scenario-engine';
import type { OptimizerSettings, ScenarioResult } from '@/modules/scenarios/model/scenario';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { Term } from '@/shared/components/Term';
import { NO_VALUE } from '@/shared/lib/format-utils';
import { Card, CardContent, CardHeader } from '@/shared/ui/card';
import { Label } from '@/shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { ComparisonSensitivity } from './ComparisonSensitivity';
import { InputCaveats, RunHistory } from './FundingEvidence';
import { ruleText } from './FundingRules';
import { costWarning, dollars, hasDollars, hasEcv, METHOD_LABELS, moneyChange } from './scenario-format';

export interface ComparisonOption {
  key: string;
  label: string;
  includedProjectIds: string[];
  optimizer?: OptimizerSettings | undefined;
}

interface ComparisonProps {
  brief?: boolean;
  options: ComparisonOption[];
  reference: ComparisonOption | undefined;
  baseline: ScenarioResult | null;
  onChange: (key: string) => void;
  projects: PrismProject[];
  includedIds: string[];
  optimizer: OptimizerSettings | undefined;
}

function Selection({ label, settings, result }: { label: string; settings: string; result: ScenarioResult }) {
  return (
    <div className="min-w-0 wrap-anywhere">
      <p className="font-semibold">{label}</p>
      <p className="text-muted-foreground">{settings}</p>
      {result.projectsWithoutEcv > 0 && <p>{result.projectsWithoutEcv} without an ECV</p>}
      {result.projectsInPersonDays > 0 && <p>{result.projectsInPersonDays} in person-days, excluded from cost and PI</p>}
      {result.projectsMissingCosts > 0 && <p>{costWarning(result)}</p>}
    </div>
  );
}

function Measure({ label, before, after, change }: { label: string; before: string; after: string; change: string }) {
  return (
    <div className="min-w-0 wrap-anywhere">
      <dt className="text-xs font-medium text-muted-foreground">{label === 'ECV' ? <Term id="ECV" /> : label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{change}</dd>
      <dd className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground tabular-nums">
        {before} <ArrowRight aria-hidden className="size-3" /><span className="sr-only">to</span> {after}
      </dd>
    </div>
  );
}

function projectCost(project: PrismProject) {
  const remaining = project.financials.resourcesRemaining;
  if (!countsDollars(project)) return `${remaining.toLocaleString()} person-days`;
  const missing = missingCosts(project);
  if (!missing) return `${dollars(remaining)} cost`;
  return remaining === 0 ? missing : `${dollars(remaining)} entered · ${missing}`;
}

function ProjectChanges({ label, projects, brief }: { brief: boolean; label: 'Added' | 'Removed'; projects: PrismProject[] }) {
  const Icon = label === 'Added' ? Plus : Minus;
  const rows = (items: PrismProject[]) => (
    <ul aria-label={label} className="divide-y">
      {items.map((p) => (
        <li key={p.id} className="break-inside-avoid py-2 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{p.name}</span>
            {(p.status === 'red-flag' || p.status === 'on-hold') && <ProjectStatusBadge status={p.status} />}
          </div>
          <p className="text-xs text-muted-foreground">
            {projectCost(p)}
            {' · '}{p.financials.ecv === null ? noEcvReason(p) ?? 'No ECV' : `${dollars(p.financials.ecv)} ECV`}
          </p>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="min-w-0">
      <h3 className="flex items-center gap-1.5 font-semibold"><Icon aria-hidden className="size-4" />{label} {projects.length}</h3>
      {rows(brief ? projects : projects.slice(0, 3))}
      {!brief && projects.length > 3 && (
        <details>
          <summary className="cursor-pointer text-sm underline underline-offset-4">{projects.length - 3} more {label.toLowerCase()}</summary>
          {rows(projects.slice(3))}
        </details>
      )}
    </div>
  );
}

const settingsText = (run: OptimizerSettings | undefined) => run
  ? `${dollars(run.budget)} budget · ${METHOD_LABELS[run.method]} · ${run.excludeOnHold ? 'On hold excluded' : 'On hold considered'}`
  : 'No run recorded';

/** Both selections use today's open projects. A saved budget describes the run, even after costs change. */
export function ScenarioComparison({ options, reference, baseline, onChange, projects, includedIds, optimizer, brief = false }: ComparisonProps) {
  const current = useMemo(() => calculateScenarioResult(projects, includedIds), [projects, includedIds]);
  const changes = useMemo(() => reference ? selectionChanges(projects, reference.includedProjectIds, includedIds) : null,
    [projects, reference, includedIds]);
  const delta = baseline && compareScenarios(baseline, current);
  const source = useRef<HTMLButtonElement>(null);
  // The budget breakdown can put the new panel several screens below its button.
  useLayoutEffect(() => {
    const el = source.current;
    if (el && el.getBoundingClientRect().bottom > window.innerHeight) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'start' });
    }
  }, []);
  return (
    <Card id="scenario-comparison" role="region" aria-labelledby="comparison-title" className="border-border/60 shadow-sm">
      <CardHeader className="flex-row flex-wrap items-center gap-3 space-y-0 pb-3">
        <SectionHeader id="comparison-title" title="Selection changes" className="mb-0 flex-1" />
        <div className="flex min-w-0 flex-wrap items-center gap-2 print:hidden">
          <Label htmlFor="comparison-source" className="text-xs">Compare with</Label>
          <Select value={reference?.key ?? ''} onValueChange={onChange}>
            <SelectTrigger ref={source} id="comparison-source" className="h-9 w-56 max-w-full scroll-mt-36">
              <SelectValue placeholder="Choose a scenario" />
            </SelectTrigger>
            <SelectContent className="max-w-[calc(100vw-2rem)]">
              {options.map(({ key, label }) => (
                <SelectItem key={key} value={key} className="wrap-anywhere">{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm print:block print:space-y-3">
        {reference && baseline && delta && changes ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 print:block print:space-y-2">
              <div className="min-w-0 wrap-anywhere">
                <Selection label={reference.label} settings={reference.key === 'all' ? 'Includes projects on hold' : settingsText(reference.optimizer)} result={baseline} />
                {reference.optimizer?.rules?.map((rule, i) => <p key={i}>{ruleText(rule, projects, reference.optimizer)}</p>)}
                {reference.optimizer && <RunHistory projects={projects} run={reference.optimizer} />}
                <InputCaveats projects={projects} includedIds={reference.includedProjectIds} />
              </div>
              <div className="min-w-0 wrap-anywhere">
                <Selection label="Current selection" settings={settingsText(optimizer)} result={current} />
                {optimizer?.rules?.map((rule, i) => <p key={i}>{ruleText(rule, projects, optimizer)}</p>)}
                {optimizer && <RunHistory projects={projects} run={optimizer} />}
                <InputCaveats projects={projects} includedIds={includedIds} />
              </div>
            </div>
            <div aria-live="polite" aria-atomic="true" className="rounded-md bg-muted/60 p-3">
              <p className="mb-2 text-xs font-medium">Change at today’s values</p>
              <dl className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <Measure label="Cost ahead" before={hasDollars(baseline) ? dollars(baseline.totalResources) : NO_VALUE}
                  after={hasDollars(current) ? dollars(current.totalResources) : NO_VALUE}
                  change={hasDollars(baseline) && hasDollars(current) ? moneyChange(delta.deltaResources) : NO_VALUE} />
                <Measure label="ECV" before={hasEcv(baseline) ? dollars(baseline.totalEcv) : NO_VALUE}
                  after={hasEcv(current) ? dollars(current.totalEcv) : NO_VALUE}
                  change={hasEcv(baseline) && hasEcv(current) ? moneyChange(delta.deltaEcv) : NO_VALUE} />
                <Measure label="Projects" before={String(baseline.projectCount)} after={String(current.projectCount)}
                  change={`${delta.deltaProjectCount > 0 ? '+' : ''}${delta.deltaProjectCount}`} />
              </dl>
            </div>
            {changes.added.length + changes.removed.length === 0 ? <p>Same projects in both selections.</p> : (
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 print:block">
                <ProjectChanges label="Added" projects={changes.added} brief={brief} />
                <ProjectChanges label="Removed" projects={changes.removed} brief={brief} />
              </div>
            )}
            {hasEcv(baseline) && hasEcv(current) && (
              <ComparisonSensitivity
                projects={projects} added={changes.added} removed={changes.removed} brief={brief}
                before={reference} after={{ includedProjectIds: includedIds, optimizer }}
                referenceEcv={baseline.totalEcv} currentEcv={current.totalEcv}
                partial={Boolean(baseline.projectsWithoutEcv || baseline.projectsMissingCosts || current.projectsWithoutEcv || current.projectsMissingCosts)}
              />
            )}
          </>
        ) : <p role="status">That saved scenario is no longer available.</p>}
      </CardContent>
    </Card>
  );
}
