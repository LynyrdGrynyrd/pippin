'use client';

import { useSearchParams } from 'next/navigation';
import { GateMeeting } from '@/modules/portfolio/ui/GateMeeting';
import { PortfolioReview } from '@/modules/portfolio/ui/PortfolioReview';
import { PageHeader } from '@/shared/components/PageHeader';
import { dataProblem } from '../data-problem';
import { useUnreadData } from './use-unread-data';

/** The storage banner is screen-only. A printed report must also say when it is incomplete. */
export function StoredPortfolioReview() {
  const params = useSearchParams();
  const unread = useUnreadData();
  if (unread('projects') || unread('portfolio') || unread('objectives') || unread('scorecards')) {
    return (
      <>
        <PageHeader title="Portfolio Review" />
        <p role="status">Portfolio review unavailable. Some records could not be read.</p>
      </>
    );
  }
  if (params?.get('meeting') === '1') {
    const initialTab = params.get('view') === 'actions' ? 'actions' : 'agenda';
    return <GateMeeting key={initialTab} initialTab={initialTab} gateReviewsUnreadable={unread('gateReviews')} exportProblem={dataProblem} />;
  }
  return <PortfolioReview gateReviewsUnreadable={unread('gateReviews')} />;
}
