'use client';

import { useMemo, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useShallow } from 'zustand/shallow';
import { useStore } from '@/composition/store';
import { generatePortfolioKpis } from '@/modules/portfolio/model/portfolio-analytics';
import { detectGridlock } from '@/modules/portfolio/model/gridlock';
import { mondayOf, staffingSchedule } from '@/modules/portfolio/model/capacity';
import { portfolioAnalytics } from '@/modules/portfolio/model/prism-portfolio';
import { SectionErrorBoundary } from '@/shared/components/error-boundary';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { formatDate, todayIso } from '@/shared/lib/format-utils';
import { Card, CardContent, CardHeader } from '@/shared/ui/card';
import { GateMonitorCard } from '@/modules/gates/ui/GateMonitor';
import { AttentionKpiCards } from './PortfolioKpiCards';
import { TopRisks } from './TopRisks';
import { UpcomingGatesCard } from './UpcomingGates';

/** Use the visitor's calendar day, including on a server in a different time zone. */
export function DashboardDate() {
  const hydrated = useStore((s) => s.isHydrated);
  if (!hydrated) return null;
  const today = todayIso();
  return <time className="text-sm text-muted-foreground tabular-nums" dateTime={today}>{formatDate(today)}</time>;
}

function StaffingClash() {
  const plan = useStore((s) => s.portfolioSettings.capacityPlan);
  const projects = useStore((s) => s.prismProjects);
  const week = mondayOf(todayIso());
  const clash = useMemo(() => plan && staffingSchedule(plan, projects).clashes.find((entry) => entry.monday >= week), [plan, projects, week]);
  if (!clash) return null;
  return (
    <Card className="break-inside-avoid border-border/60">
      <CardHeader className="p-4 pb-3 sm:px-5">
        <SectionHeader title="Next staffing clash" className="mb-0" />
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-5">
        <Link href="/capacity#staffing-clashes" prefetch={false}
          className="group flex flex-wrap items-center justify-between gap-2 rounded-sm wrap-anywhere focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex flex-col gap-1">
            <span className="font-medium underline-offset-4 group-hover:underline">{clash.person.name}</span>
            <span className="text-sm text-muted-foreground">Week of {formatDate(clash.monday)}</span>
          </span>
          <span className="flex items-center gap-2">
            <StatusBadge tone="warning">{clash.short} h short</StatusBadge>
            <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground print:hidden" />
          </span>
        </Link>
      </CardContent>
    </Card>
  );
}

interface DashboardProps {
  banner?: ReactNode;
  agendaIncomplete?: boolean;
  planIncomplete?: boolean;
  meetingUnavailable?: boolean;
}

/**
 * The dashboard answers one question: what needs a decision this week. The gate reviews the monitor
 * asks for, the ones coming up, and the worst open risks. Whether the mix is right is the Portfolio
 * page's question.
 */
export function PrismDashboard({ banner, agendaIncomplete = false, planIncomplete, meetingUnavailable = false }: DashboardProps) {
  const { prismProjects, prismIdeas, gridlockThreshold } = useStore(
    useShallow((state) => ({
      prismProjects: state.prismProjects,
      prismIdeas: state.prismIdeas,
      gridlockThreshold: portfolioAnalytics(state.portfolioSettings).gridlockThreshold,
    })),
  );
  const kpis = useMemo(() => generatePortfolioKpis(prismProjects, prismIdeas), [prismProjects, prismIdeas]);
  const gridlock = useMemo(() => detectGridlock(prismProjects, gridlockThreshold), [prismProjects, gridlockThreshold]);

  return (
    <div className="@container flex flex-col gap-4">
      <SectionErrorBoundary fallbackLabel="First-Visit Strip">{banner}</SectionErrorBoundary>

      <SectionErrorBoundary fallbackLabel="KPI Cards">
        <div id="tour-kpi-cards" className="@container scroll-mt-16">
          <AttentionKpiCards kpis={kpis} gridlock={gridlock} />
        </div>
      </SectionErrorBoundary>

      <div className="grid min-w-0 items-start gap-4 @min-[56rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] print:block">
        <SectionErrorBoundary fallbackLabel="Gate Monitor">
          <GateMonitorCard projects={prismProjects} incomplete={agendaIncomplete} meetingUnavailable={meetingUnavailable} />
        </SectionErrorBoundary>
        <div className="flex min-w-0 flex-col gap-4 print:mt-4">
          <SectionErrorBoundary fallbackLabel="Upcoming Gate Reviews">
            <UpcomingGatesCard projects={prismProjects} incomplete={agendaIncomplete} />
          </SectionErrorBoundary>
          {!planIncomplete && (
            <SectionErrorBoundary fallbackLabel="Staffing clash">
              <StaffingClash />
            </SectionErrorBoundary>
          )}
          <Card className="border-border/60 break-inside-avoid">
            <CardHeader className="p-4 pb-3 sm:px-5">
              <SectionHeader title="Top Risks" className="mb-0" />
            </CardHeader>
            <CardContent className="px-4 pb-4 sm:px-5">
              <SectionErrorBoundary fallbackLabel="Top Risks">
                <TopRisks projects={prismProjects} />
              </SectionErrorBoundary>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
