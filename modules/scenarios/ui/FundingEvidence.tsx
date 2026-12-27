import { AlertCircle } from 'lucide-react';
import { unconfirmedEcvInputs } from '@/modules/financials/model';
import { ecvGate, missingCosts, type PrismProject, VALUES_ASSUME_NOW } from '@/modules/projects/model';
import { appliedAdjustments, changedInputs, unvaluedExposure } from '@/modules/scenarios/model/funding-analysis';
import { calculateScenarioResult, cents, countsDollars } from '@/modules/scenarios/model/scenario-engine';
import type { OptimizerSettings } from '@/modules/scenarios/model/scenario';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { NO_VALUE } from '@/shared/lib/format-utils';
import { dollars, hasDollars, hasEcv, METHOD_LABELS, moneyChange } from './scenario-format';
import { ruleText } from './FundingRules';

interface EvidenceProps {
  projects: PrismProject[];
  includedIds: string[];
  optimizer: OptimizerSettings | undefined;
  brief: boolean;
  name: string;
}

export function RunHistory({ projects, run }: { projects: PrismProject[]; run: OptimizerSettings }) {
  if (!run.inputs) return <p>Original inputs unavailable. Run again to record them.</p>;
  const changed = changedInputs(run, projects);
  if (!changed.length) return null;
  const original = run.inputs.filter((input) => input.included);
  return (
    <div className="flex gap-2 rounded-md border border-warning/50 p-2 text-sm wrap-anywhere">
      <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
      <div>
        <p>Inputs changed since the run · {changed.join(', ')}. Run again before deciding.</p>
        <p>At the run · {dollars(original.reduce((sum, p) => sum + cents(p.cost), 0) / 100)} cost · {dollars(original.reduce((sum, p) => sum + (p.ecv ?? 0), 0))} project ECV.</p>
      </div>
    </div>
  );
}

export function InputCaveats({ projects, includedIds }: Pick<EvidenceProps, 'projects' | 'includedIds'>) {
  const selected = new Set(includedIds);
  const flags = projects.flatMap((p) => {
    if (!selected.has(p.id)) return [];
    const unconfirmed = p.financials.ecv === null ? [] : unconfirmedEcvInputs(p.financials, ecvGate(p));
    const missing = countsDollars(p) ? missingCosts(p) : null;
    if (!unconfirmed.length && !missing) return [];
    return [<li key={p.id} className="break-inside-avoid wrap-anywhere">
      {p.name} · {[missing, ...unconfirmed.map((name) => name + ' at 50% unconfirmed')].filter(Boolean).join(' · ')}
    </li>];
  });
  return flags.length > 0 ? (
    <div className="rounded-md border border-warning/40 px-3 py-2 text-sm">
      <h3 className="flex items-center gap-2 font-medium"><AlertCircle aria-hidden className="size-4 text-warning" />Verify before funding</h3>
      <ul className="mt-1">{flags}</ul>
    </div>
  ) : null;
}

export function FundingEvidence({ projects, includedIds, optimizer, brief, name }: EvidenceProps) {
  const result = calculateScenarioResult(projects, includedIds);
  const outside = unvaluedExposure(projects, includedIds);
  const applied = appliedAdjustments(optimizer?.rules ?? [], projects, includedIds);
  const benefit = applied.reduce((sum, rule) => sum + rule.amount, 0);
  const balance = optimizer && !result.projectsMissingCosts && !result.projectsInPersonDays
    ? (cents(optimizer.budget) - cents(result.totalResources)) / 100 : null;
  return (
    <div className="flex flex-col gap-3 text-sm wrap-anywhere print:block print:space-y-3">
      {brief && (
        <section className="rounded-lg border p-4">
          <SectionHeader title={'Funding brief · ' + (name.trim() || 'Untitled Scenario')} />
          <p>Proposal for gate review. Project status stays unchanged until a separate decision is recorded.</p>
          <div className="my-3 grid gap-2 sm:grid-cols-3">
            {[
              ['Projects selected', result.projectCount],
              ['Cost ahead', hasDollars(result) ? dollars(result.totalResources) : NO_VALUE],
              ['Project ECV', hasEcv(result) ? dollars(result.totalEcv) : NO_VALUE],
            ].map(([label, value]) => <div key={label}><p className="text-muted-foreground">{label}</p><strong className="text-lg">{value}</strong></div>)}
          </div>
          {optimizer ? (
            <>
              <p>{METHOD_LABELS[optimizer.method]} · {dollars(optimizer.budget)} budget
                {balance !== null && ' · ' + dollars(Math.abs(balance)) + (balance < 0 ? ' over budget' : ' left')}
              </p>
              <p>{optimizer.excludeOnHold ? 'Projects on hold excluded' : 'Projects on hold considered'}</p>
              <ul>{optimizer.rules?.map((rule, i) => <li key={i}>{ruleText(rule, projects, optimizer)}</li>)}</ul>
            </>
          ) : <p>Manual selection. No run recorded.</p>}
          {result.projectsWithoutEcv > 0 && <p>{result.projectsWithoutEcv} selected without ECV. Only available values are shown.</p>}
          {result.projectsMissingCosts > 0 && <p>Costs are incomplete. Entered amounts only.</p>}
          {result.projectsInPersonDays > 0 && <p>Cost excludes {result.projectsInPersonDays} tracked in person-days.</p>}
          <p className="mt-2 text-xs text-muted-foreground">{VALUES_ASSUME_NOW}</p>
        </section>
      )}
      {optimizer && <RunHistory projects={projects} run={optimizer} />}
      {applied.length > 0 && (
        <div className="rounded-md bg-muted/60 p-3">
          <p className="font-semibold">Adjusted ECV {dollars(result.totalEcv + benefit)}</p>
          <p>{dollars(result.totalEcv)} project ECV · {moneyChange(benefit)} joint adjustment. PI uses project values alone.</p>
          {applied.map((rule, i) => <p key={i}>Applied · {ruleText(rule, projects, optimizer)}</p>)}
        </div>
      )}
      {outside.count > 0 && (
        <div className="rounded-md border p-3">
          <p className="font-medium">Outside this selection · {outside.count} not valued yet</p>
          <p>{outside.dollars === null ? 'No dollar estimate available' : dollars(outside.dollars) + ' in entered costs'}
            {outside.days > 0 && ' · ' + outside.days.toLocaleString() + ' person-days separately'}.
            {outside.incomplete > 0 && ' ' + outside.incomplete + ' with incomplete costs.'} This work needs a separate review.</p>
        </div>
      )}
      <InputCaveats projects={projects} includedIds={includedIds} />
    </div>
  );
}
