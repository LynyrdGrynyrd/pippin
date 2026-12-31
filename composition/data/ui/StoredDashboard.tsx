'use client';

import { PrismDashboard } from '@/modules/portfolio/ui/PrismDashboard';
import { DemoDataBanner } from './DemoDataBanner';
import { ShortLivedStorageNotice } from './ShortLivedStorageNotice';
import { useUnreadData } from './use-unread-data';

export function StoredDashboard() {
  const unread = useUnreadData();
  return (
    <PrismDashboard
      agendaIncomplete={unread('gateReviews') || unread('projects') || unread('scorecards')}
      planIncomplete={unread('portfolio') || unread('projects')}
      meetingUnavailable={unread('portfolio') || unread('objectives')}
      banner={<><DemoDataBanner /><ShortLivedStorageNotice /></>}
    />
  );
}
