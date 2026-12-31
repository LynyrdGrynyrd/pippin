import type { Metadata } from 'next';
import { HydrationGate } from '@/composition/providers/HydrationGate';
import { MigrationWorkbench } from '@/composition/data/ui/MigrationWorkbench';
import { PageHeader } from '@/shared/components/PageHeader';

export const metadata: Metadata = { title: 'Migration | Pippin' };

export default function MigrationPage() {
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title="Migration" />
      <HydrationGate>
        <MigrationWorkbench />
      </HydrationGate>
    </div>
  );
}
