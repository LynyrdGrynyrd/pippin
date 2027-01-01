import Link from 'next/link';
import { ArrowRight, History } from 'lucide-react';
import { useStore } from '@/composition/store';
import type { GateReviewRecord } from '@/modules/gates/model';
import { decisionText, GATE_REVIEW_DECISION_META, reviewSheetPath } from '@/modules/gates/ui/gate-review-meta';
import { ReviewQueue } from '@/modules/gates/ui/ReviewQueue';
import { executiveChanges, latestSnapshot } from '@/modules/portfolio/model/executive-dashboard';
import type { PortfolioSnapshot, SnapshotItem } from '@/modules/portfolio/model/snapshot-schema';
import type { PrismProject } from '@/modules/projects/model';
import { allows } from '@/platform/auth/permissions';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { formatCurrency, formatDate, labelize, NO_VALUE } from '@/shared/lib/format-utils';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { PortfolioBaseline } from './PortfolioBaseline';

const money = (value: number | null) => value === null ? NO_VALUE : formatCurrency(value);
const signed = (value: number) => (value >= 0.5 ? '+' : '') + money(Math.abs(value) < 0.5 ? 0 : value);
const remaining = ({ remaining, unit }: SnapshotItem) =>
  unit === 'dollars' ? money(remaining) : remaining === null ? NO_VALUE : `${remaining} ${unit}`;

type Change = ReturnType<typeof executiveChanges>['changed'][number];

function ChangeRow({ row, project }: { row: Change; project: PrismProject | undefined }) {
  const { before, after, comparable, delta, revisions, inputs } = row;
  const name = after?.name ?? before?.name;
  const warnings = [...new Set([...(before?.warnings ?? []), ...(after?.warnings ?? [])])];
  return (
    <li className="flex break-inside-avoid flex-col gap-1 py-3 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        {project ? (
          <Link href={`/pipeline/${project.id}`} prefetch={false} className="font-semibold underline decoration-input underline-offset-4 hover:decoration-current">{name}</Link>
        ) : <strong>{name}</strong>}
        <span className="font-semibold tabular-nums">
          {!before ? 'Added' : !after ? 'Left pipeline' : !comparable ? 'ECV excluded' : delta ? signed(delta) : 'ECV unchanged'}
        </span>
      </div>
      {before && after && (
        <div className="flex flex-col gap-1 text-muted-foreground">
          {before.name !== after.name && <p>Previously {before.name}</p>}
          {before.status !== after.status && <p>{labelize(before.status)} → {labelize(after.status)}</p>}
          {before.stage !== after.stage && <p>{labelize(before.stage)} → {labelize(after.stage)}</p>}
          {before.gate !== after.gate && <p>ECV gate {before.gate} → {after.gate}</p>}
          {before.ecv !== after.ecv && <p>ECV {money(before.ecv)} → {money(after.ecv)}</p>}
          {inputs.length > 0 && <p>Inputs changed · {inputs.map(labelize).join(', ')}</p>}
          {(before.remaining !== after.remaining || before.unit !== after.unit) &&
            <p>Remaining {remaining(before)} → {remaining(after)}</p>}
          {revisions.map(({ prior, next }) => (
            <p key={next.stage}>
              {next.stage} · {(['plan', 'estimate', 'spent', 'remaining'] as const)
                .filter((key) => prior[key] !== next[key])
                .map((key) => `${key === 'plan' ? 'approved budget' : key} ${money(prior[key])} → ${money(next[key])}`).join(' · ')}
            </p>
          ))}
          {warnings.length > 0 && <p>{warnings.join(' · ')}</p>}
        </div>
      )}
    </li>
  );
}

interface ComparisonProps {
  live: PortfolioSnapshot;
  projects: Map<string, PrismProject>;
  decisions: GateReviewRecord[] | null;
}

function Comparison({ before, live, projects, decisions }: ComparisonProps & { before: PortfolioSnapshot }) {
  const { changed, comparable, ecvChange, currentValue, priorValue, added, removed } = executiveChanges(before, live);
  const recorded = decisions?.filter((r) => Date.parse(r.createdAt) > Date.parse(before.capturedAt))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return (
    <>
      <p className="font-medium">{before.label} · {formatDate(before.capturedAt)} → Today</p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md bg-muted p-4 print:border print:p-2">
        <div className="tabular-nums">
          <p className="text-xs font-semibold tracking-wide uppercase">Comparable ECV change</p>
          <p className="text-2xl font-bold text-primary">{ecvChange === null ? NO_VALUE : signed(ecvChange)}</p>
          {comparable > 0 && <p>{money(priorValue)} → {money(currentValue)}</p>}
        </div>
        <div className="flex-1 basis-60">
          <p className="font-medium">{comparable} comparable · {added} added · {removed} left the pipeline</p>
          <p>{comparable ? 'Only projects valued without warnings on both dates count.' : 'No comparable ECV. No project had a value without warnings on both dates.'}</p>
        </div>
      </div>
      {changed.length ? (
        <ReviewQueue label="Changed projects" entries={changed} noun="changed projects">
          {(row) => <ChangeRow key={row.id} row={row} project={projects.get(row.id)} />}
        </ReviewQueue>
      ) : <p>No changes to the open projects tracked in this snapshot.</p>}
      {recorded && recorded.length > 0 && (
        <div className="border-t pt-3">
          <p className="mb-1 font-semibold">Gate decisions recorded since the snapshot ({recorded.length})</p>
          <ReviewQueue label="Recorded decisions" entries={recorded} noun="recorded decisions">
            {(review) => {
              const meta = GATE_REVIEW_DECISION_META[review.decision];
              const project = projects.get(review.projectId);
              const name = `Gate ${review.gateNumber} · ${review.snapshot?.projectHeader?.name || project?.name || NO_VALUE}`;
              return (
                <li key={review.id} className="flex break-inside-avoid flex-wrap items-center gap-2 py-2">
                  <Badge className={meta.badgeClass} variant="outline">{meta.icon({ className: 'mr-1 size-3' })}{decisionText(review)}</Badge>
                  {project ? (
                    <Link href={reviewSheetPath(project.id, review.id)} prefetch={false} className="font-medium underline decoration-input underline-offset-4 hover:decoration-current">{name}</Link>
                  ) : name}
                  <span className="text-muted-foreground">Recorded {formatDate(review.createdAt)}</span>
                </li>
              );
            }}
          </ReviewQueue>
        </div>
      )}
    </>
  );
}

export function ExecutiveChanges(props: ComparisonProps) {
  const portfolio = useStore((s) => s.prismPortfolio);
  const canSave = useStore((s) => allows(s.viewerRole, 'edit:portfolio-config'));
  const latest = latestSnapshot(portfolio);
  return (
    <Card className="p-4 sm:p-5">
      <section aria-labelledby="change-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SectionHeader id="change-heading" title="Since the last review" className="mb-0 flex-1 basis-60" />
          {latest && (
            <Button className="print:hidden" asChild size="sm" variant="ghost">
              <Link href="/portfolio#history"><History aria-hidden="true" />Portfolio History</Link>
            </Button>
          )}
        </div>
        {!latest ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex-1 basis-72">No snapshot yet. A saved snapshot sets the baseline for changes in value, budgets and gate decisions.</p>
            <Button className="print:hidden" asChild size="sm" variant="outline">
              <Link href="/portfolio#history">{canSave ? 'Save first snapshot' : 'Portfolio History'}<ArrowRight aria-hidden="true" /></Link>
            </Button>
          </div>
        ) : (
          <PortfolioBaseline>{(before) => before && <Comparison before={before} {...props} />}</PortfolioBaseline>
        )}
      </section>
    </Card>
  );
}
