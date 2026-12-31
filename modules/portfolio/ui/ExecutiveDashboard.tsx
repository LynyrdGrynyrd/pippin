'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, FileText, Presentation, Printer } from 'lucide-react';
import { useStore } from '@/composition/store';
import { ReviewQueue } from '@/modules/gates/ui/ReviewQueue';
import { useGateAgenda } from '@/modules/gates/ui/use-gate-monitor';
import { mondayOf, staffingSchedule } from '@/modules/portfolio/model/capacity';
import { capturePortfolio, snapshotSummary } from '@/modules/portfolio/model/portfolio-snapshot';
import type { PortfolioSnapshot } from '@/modules/portfolio/model/snapshot-schema';
import { upcomingGates } from '@/modules/portfolio/model/upcoming-gates';
import { isActiveProject, noEcvReason, openRisksAcross, riskBand, type PrismProject } from '@/modules/projects/model';
import { allows } from '@/platform/auth/permissions';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { Term } from '@/shared/components/Term';
import { formatCurrency, formatCurrencyShort, formatDate, NO_VALUE, todayIso } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { ExecutiveChanges } from './ExecutiveChanges';
import { ReviewAgenda } from './ReviewAgenda';
import { TopRisks } from './TopRisks';

function Staffing({ projects, today }: { projects: PrismProject[]; today: string }) {
  const plan = useStore((s) => s.portfolioSettings.capacityPlan);
  const schedule = useMemo(() => plan && staffingSchedule(plan, projects), [plan, projects]);
  const monday = mondayOf(today);
  const next = schedule?.clashes.find((entry) => entry.monday >= monday);
  const scheduled = schedule?.weeks.some((week) => week.monday >= monday);
  return (
    <Card className="break-inside-avoid p-4 sm:p-5">
      <SectionHeader title="Staffing" />
      <Link className="group flex flex-col gap-1 rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
        href={next ? '/capacity#staffing-clashes' : '/capacity'} prefetch={false}>
        {next ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold underline-offset-4 group-hover:underline">{next.person.name}</span>
              <StatusBadge tone="warning">{next.short} h short</StatusBadge>
            </div>
            <span>Week of {formatDate(next.monday)} · {next.needed} h booked against {next.person.availableHours} h</span>
            <span className="text-muted-foreground">{next.assignments.map(({ project }) => project?.name).join(' · ')}</span>
          </>
        ) : (
          <span className="flex items-center justify-between gap-2 underline-offset-4 group-hover:underline">
            {scheduled ? 'No staffing clashes this week or later.' : 'No assignments this week or later.'}
            <ArrowRight className="size-4 shrink-0 print:hidden" aria-hidden="true" />
          </span>
        )}
      </Link>
    </Card>
  );
}

function FinancialChecks({ live, projects }: { live: PortfolioSnapshot; projects: Map<string, PrismProject> }) {
  const checks = live.items.filter((item) => item.ecv === null || item.ecv < 0 || item.warnings.length > 0)
    .sort((a, b) => (a.ecv ?? Infinity) - (b.ecv ?? Infinity));
  return (
    <Card className="p-4 sm:p-5">
      <SectionHeader title="Financial checks" />
      {checks.length === 0 ? <p>No missing, provisional or negative values.</p> : (
        <ReviewQueue entries={checks} label="Financial checks" noun="financial checks">
          {({ id, name, ecv, warnings }) => {
            const reason = noEcvReason(projects.get(id)!);
            return (
              <li key={id} className="break-inside-avoid py-2 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <Link className="font-medium underline decoration-input underline-offset-4 hover:decoration-current"
                    href={`/pipeline/${id}/financials`} prefetch={false}>{name}</Link>
                  {ecv !== null && <StatusBadge tone={ecv < 0 ? 'danger' : 'warning'}>{formatCurrency(ecv)} ECV</StatusBadge>}
                </div>
                <p className="text-muted-foreground">{reason ?? warnings.join(' · ')}</p>
              </li>
            );
          }}
        </ReviewQueue>
      )}
    </Card>
  );
}

interface ExecutiveProps {
  agendaIncomplete?: boolean;
  planIncomplete?: boolean;
  meetingUnavailable?: boolean;
}

export function ExecutiveDashboard({ planIncomplete, ...props }: ExecutiveProps) {
  if (planIncomplete) return <p role="status">Executive view unavailable. Some portfolio or project records could not be read.</p>;
  return <ExecutiveReport {...props} />;
}

function ExecutiveReport({ agendaIncomplete = false, meetingUnavailable }: ExecutiveProps) {
  const projects = useStore((s) => s.prismProjects);
  const name = useStore((s) => s.prismPortfolio?.name);
  const role = useStore((s) => s.viewerRole);
  const reviews = useStore((s) => s.gateReviews);
  const { ready, flagged, unavailable } = useGateAgenda(projects, agendaIncomplete);
  const today = todayIso();
  const live = useMemo(() => capturePortfolio(projects, 'Current portfolio', 'current', new Date().toISOString()), [projects]);
  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const { value, provisional, count, valued } = snapshotSummary(live);
  const risks = openRisksAcross(projects.filter(isActiveProject));
  const high = risks.filter(({ risk }) => riskBand(risk) === 'high').length;
  const overdue = flagged.filter(({ signals }) => signals.some((s) =>
    s.kind === 'next-gate-date-passed' || s.kind === 'gate-date-passed' || (s.kind === 'hold-due' && s.overdue))).length;
  const upcoming = ready ? upcomingGates(projects, today, 30, reviews) : [];
  const first = upcoming[0];
  const canMeet = ready && !meetingUnavailable && flagged.length > 0;
  return (
    <article aria-label="Executive dashboard" className="@container flex flex-col gap-4 text-sm wrap-anywhere print:block print:text-xs print:[&>*]:mb-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {name && <>{name} · </>}Executive review
        </p>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button size="sm" variant="outline" asChild>
            <Link href="/portfolio/review" prefetch={false}><FileText aria-hidden="true" />Portfolio Review</Link>
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()} disabled={!ready}>
            <Printer aria-hidden="true" />Print
          </Button>
          {canMeet && (
            <Button size="sm" asChild>
              <Link href="/portfolio/review?meeting=1" prefetch={false}>
                <Presentation aria-hidden="true" />{allows(role, 'edit:projects') ? 'Start meeting' : 'Open meeting'}
              </Link>
            </Button>
          )}
        </div>
      </div>
      <dl className="grid break-inside-avoid gap-4 rounded-xl border bg-primary p-4 text-primary-foreground tabular-nums sm:p-6 @min-[21rem]:grid-cols-2 @min-[49rem]:grid-cols-[1.4fr_1fr_1fr_1fr] dark:bg-card dark:text-foreground print:grid-cols-4 print:bg-card print:p-3 print:text-foreground [&_dt]:text-xs [&_dt]:font-semibold [&_dt]:tracking-wide [&_dt]:uppercase">
        <div>
          <dt>Current <Term id="ECV" /></dt>
          <dd className="my-1 text-2xl font-bold @min-[28rem]:text-3xl print:text-3xl">{value === null ? NO_VALUE : formatCurrencyShort(value)}</dd>
          <dd>{valued} of {count} valued · {provisional} provisional</dd>
        </div>
        <div>
          <dt>Open projects</dt>
          <dd className="my-1 text-2xl font-bold @min-[28rem]:text-3xl print:text-3xl">
            <Link href="/pipeline" prefetch={false} className="group inline-flex items-center gap-2">
              <span className="sr-only">Open projects </span>{count}
              <ArrowRight className="size-4 group-hover:translate-x-1 print:hidden" aria-hidden="true" />
            </Link>
          </dd>
          <dd>{live.items.filter((item) => item.status === 'on-hold').length} on hold</dd>
        </div>
        <div>
          <dt>Gate reviews needed</dt>
          <dd className="my-1 text-2xl font-bold @min-[28rem]:text-3xl print:text-3xl">{ready ? flagged.length : NO_VALUE}</dd>
          {ready && <dd>{overdue} overdue {overdue === 1 ? 'gate' : 'gates'}</dd>}
        </div>
        <div>
          <dt>Open risks</dt>
          <dd className="my-1 text-2xl font-bold @min-[28rem]:text-3xl print:text-3xl">{risks.length}</dd>
          <dd>{high} in the High band</dd>
        </div>
      </dl>

      <div className="grid min-w-0 items-start gap-4 @min-[55rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] print:block">
        <div className="flex min-w-0 flex-col gap-4 print:block print:[&>*]:mb-3">
          <ExecutiveChanges live={live} projects={byId} decisions={ready ? reviews : null} />
          <Card className="p-4 sm:p-5">
            {!ready ? <p role="status">{unavailable ? 'Gate agenda unavailable. Some records could not be read.' : 'Loading gate agenda…'}</p> : (
              <>
                {flagged.length ? <ReviewAgenda entries={flagged} /> : <SectionHeader title="No project needs a gate review" />}
                <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t pt-3">
                  <p>{upcoming.length} gate {upcoming.length === 1 ? 'review' : 'reviews'} in the next 30 days</p>
                  {first && (
                    <Link href={`/pipeline/${first.project.id}/one-pager`} prefetch={false}
                      className="font-medium underline decoration-input underline-offset-4 hover:decoration-current">
                      Next · {first.project.name} · {formatDate(first.date)}
                    </Link>
                  )}
                </div>
              </>
            )}
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-4 print:block print:[&>*]:mb-3">
          <Staffing projects={projects} today={today} />
          <FinancialChecks live={live} projects={byId} />
          <Card className="p-4 sm:p-5">
            <SectionHeader title="Risk register" />
            <TopRisks projects={projects} />
          </Card>
        </div>
      </div>
    </article>
  );
}
