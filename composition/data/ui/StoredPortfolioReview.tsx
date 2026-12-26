'use client';

import { PortfolioReview } from '@/modules/portfolio/ui/PortfolioReview';
import { PageHeader } from '@/shared/components/PageHeader';
import { useUnreadData } from './use-unread-data';

/** The storage banner is screen-only. A printed report must also say when it is incomplete. */
export function StoredPortfolioReview() {
  const unread = useUnreadData();
  if (unread('projects') || unread('portfolio') || unread('objectives') || unread('scorecards')) {
    return (
      <>
        <PageHeader title="Portfolio Review" />
        <p role="status">Portfolio review unavailable. Some records could not be read.</p>
      </>
    );
  }
  return <PortfolioReview gateReviewsUnreadable={unread('gateReviews')} />;
}
