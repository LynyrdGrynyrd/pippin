'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BriefcaseBusiness, LayoutDashboard } from 'lucide-react';
import { ReviewInbox } from '@/modules/gates/ui/ReviewInbox';
import { PrismDashboard } from '@/modules/portfolio/ui/PrismDashboard';
import { SectionErrorBoundary } from '@/shared/components/error-boundary';
import { Button } from '@/shared/ui/button';
import { DemoDataBanner } from './DemoDataBanner';
import { ShortLivedStorageNotice } from './ShortLivedStorageNotice';
import { useUnreadData } from './use-unread-data';

const ExecutiveDashboard = dynamic(
  () => import('@/modules/portfolio/ui/ExecutiveDashboard').then((m) => m.ExecutiveDashboard),
  { loading: () => <p role="status">Loading executive view…</p> },
);

function useExecutiveView() {
  return useSearchParams()?.get('view') === 'executive';
}

export function DashboardViews() {
  const executive = useExecutiveView();
  return (
    <nav aria-label="Dashboard views" className="flex flex-wrap gap-1 rounded-lg border bg-card p-1 shadow-sm print:hidden">
      <Button asChild variant={executive ? 'ghost' : 'default'} size="sm" className="gap-1 px-2 sm:gap-2 sm:px-3">
        <Link href="/dashboard" aria-current={!executive ? 'page' : undefined} scroll={false}>
          <LayoutDashboard aria-hidden="true" />Operating
        </Link>
      </Button>
      <Button asChild variant={executive ? 'default' : 'ghost'} size="sm" className="gap-1 px-2 sm:gap-2 sm:px-3">
        <Link href="/dashboard?view=executive" aria-current={executive ? 'page' : undefined} scroll={false}>
          <BriefcaseBusiness aria-hidden="true" />Executive
        </Link>
      </Button>
    </nav>
  );
}

export function StoredDashboard() {
  const unread = useUnreadData();
  const executive = useExecutiveView();
  const props = {
    agendaIncomplete: unread('gateReviews') || unread('projects') || unread('scorecards'),
    planIncomplete: unread('portfolio') || unread('projects'),
    meetingUnavailable: unread('portfolio') || unread('objectives'),
  };
  const banner = (
    <div className="flex flex-col gap-3 empty:hidden">
      <DemoDataBanner />
      <ShortLivedStorageNotice />
      {!executive && <ReviewInbox incomplete={props.agendaIncomplete} />}
    </div>
  );
  if (!executive) return <PrismDashboard {...props} banner={banner} />;
  return (
    <div className="flex flex-col gap-4">
      {!props.planIncomplete && banner}
      <SectionErrorBoundary fallbackLabel="Executive dashboard">
        <ExecutiveDashboard {...props} />
      </SectionErrorBoundary>
    </div>
  );
}
