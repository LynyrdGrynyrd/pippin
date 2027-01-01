import type { Metadata } from 'next';
import { HydrationGate } from '@/composition/providers/HydrationGate';
import { DashboardViews, StoredDashboard } from '@/composition/data/ui/StoredDashboard';
import { DashboardDate } from '@/modules/portfolio/ui/PrismDashboard';
import { PageHeader } from '@/shared/components/PageHeader';

export const metadata: Metadata = {
  title: 'Dashboard | Pippin',
};

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" label={<DashboardDate />} actions={<DashboardViews />} />

      <HydrationGate>
        <StoredDashboard />
      </HydrationGate>
    </div>
  );
}
