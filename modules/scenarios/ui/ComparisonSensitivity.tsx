import { appliedAdjustments, probabilityTests } from '@/modules/scenarios/model/funding-analysis';
import type { OptimizerSettings } from '@/modules/scenarios/model/scenario';
import type { PrismProject } from '@/modules/projects/model';
import { ruleText } from './FundingRules';
import { dollars, moneyChange } from './scenario-format';

interface ComparisonSensitivityProps {
  projects: PrismProject[];
  added: PrismProject[];
  removed: PrismProject[];
  before: { includedProjectIds: string[]; optimizer?: OptimizerSettings | undefined };
  after: { includedProjectIds: string[]; optimizer: OptimizerSettings | undefined };
  referenceEcv: number;
  currentEcv: number;
  brief: boolean;
  partial: boolean;
}

const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 5 }).format;

export function ComparisonSensitivity({
  projects, added, removed, before, after, referenceEcv, currentEcv, brief, partial,
}: ComparisonSensitivityProps) {
  const reference = appliedAdjustments(before.optimizer?.rules ?? [], projects, before.includedProjectIds);
  const current = appliedAdjustments(after.optimizer?.rules ?? [], projects, after.includedProjectIds);
  const from = reference.reduce((sum, rule) => sum + rule.amount, referenceEcv);
  const to = current.reduce((sum, rule) => sum + rule.amount, currentEcv);
  const delta = to - from;
  const tests = probabilityTests(added, removed, delta);
  if (!current.length && !reference.length && !tests.length) return null;

  function sensitivityRows(rows: typeof tests) {
    return (
      <ul className="divide-y">
        {rows.map((test) => (
          <li key={test.project.id + ':' + test.label} className="break-inside-avoid py-2 text-sm wrap-anywhere">
            <p className="font-medium">
              {test.project.name} · {test.label} {percent(test.probability)}{test.unconfirmed && ' unconfirmed'}
              {test.flips && ' · Ranking reverses'}
            </p>
            <p className="tabular-nums">
              At {percent(test.low)} · {moneyChange(test.lowDelta)}. At {percent(test.high)} · {moneyChange(test.highDelta)}.
              {' '}{test.threshold !== null ? 'Break-even at ' + percent(test.threshold) + '.' :
                test.lowDelta === 0 && test.highDelta === 0 ? 'Tied throughout.' : 'No tie between 0% and 100%.'}
            </p>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="flex flex-col gap-3 print:block">
      {partial && <p>Only entered costs and available ECVs count. Resolve missing values before choosing a funding plan.</p>}
      {(current.length > 0 || reference.length > 0) && (
        <div className="rounded-md border p-3 wrap-anywhere">
          <h3 className="font-semibold">Adjusted ECV change · {moneyChange(delta)}</h3>
          <p>{dollars(from)} reference · {dollars(to)} current</p>
          <p>Joint adjustments apply only to a funded, eligible pair. Each break-even holds every other adjustment fixed.</p>
          {reference.map((rule, index) => <p key={'ref' + index}>
            Reference · {ruleText(rule, projects, before.optimizer)} · Break-even {moneyChange(rule.amount + delta)}.
          </p>)}
          {current.map((rule, index) => <p key={'now' + index}>
            Current · {ruleText(rule, projects, after.optimizer)} · Break-even {moneyChange(rule.amount - delta)}.
          </p>)}
        </div>
      )}
      {tests.length > 0 && (
        <div>
          <h3 className="font-semibold">What could reverse the ranking?</h3>
          <p className="text-sm text-muted-foreground">
            Current ECV minus reference ECV{(current.length > 0 || reference.length > 0) && ', including joint adjustments'}.
            Vary one probability by up to five percentage points. Projects and all other inputs stay fixed.
          </p>
          {sensitivityRows(brief ? tests : tests.slice(0, 3))}
          {!brief && tests.length > 3 && (
            <details>
              <summary className="cursor-pointer underline underline-offset-4">{tests.length - 3} more probability tests</summary>
              {sensitivityRows(tests.slice(3))}
            </details>
          )}
        </div>
      )}
    </div>
  );
}
