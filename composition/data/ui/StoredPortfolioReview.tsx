'use client';

import { useSearchParams } from 'next/navigation';
import { GateMeeting } from '@/modules/portfolio/ui/GateMeeting';
import { PortfolioReview } from '@/modules/portfolio/ui/PortfolioReview';
import { PageHeader } from '@/shared/components/PageHeader';
import { useUnreadData } from './use-unread-data';

/** The storage banner is screen-only. A printed report must also say when it is incomplete. */
export function StoredPortfolioReview() {
  const meeting = useSearchParams()?.get('meeting') === '1';
  const unread = useUnreadData();
  if (unread('projects') || unread('portfolio') || unread('objectives') || unread('scorecards')) {
    return (
      <>
        <PageHeader title="Portfolio Review" />
        <p role="status">Portfolio review unavailable. Some records could not be read.</p>
      </>
    );
  }
  if (meeting) return <GateMeeting gateReviewsUnreadable={unread('gateReviews')} />;
  return <PortfolioReview gateReviewsUnreadable={unread('gateReviews')} />;
}
