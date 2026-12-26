import type { Metadata } from 'next';
import { HydrationGate } from '@/composition/providers/HydrationGate';
import { StoredPortfolioReview } from '@/composition/data/ui/StoredPortfolioReview';

export const metadata: Metadata = {
  title: 'Portfolio Review | Pippin',
};

export default function PortfolioReviewPage() {
  return (
    <HydrationGate>
      <StoredPortfolioReview />
    </HydrationGate>
  );
}
