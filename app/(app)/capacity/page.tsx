import type { Metadata } from 'next';
import { HydrationGate } from '@/composition/providers/HydrationGate';
import { StoredCapacity } from '@/composition/data/ui/StoredCapacity';
import { PageHeader } from '@/shared/components/PageHeader';

export const metadata: Metadata = { title: 'Capacity | Pippin' };

export default function CapacityPage() {
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title="Capacity" />
      <HydrationGate>
        <StoredCapacity />
      </HydrationGate>
    </div>
  );
}
