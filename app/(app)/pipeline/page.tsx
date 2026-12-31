import type { Metadata } from 'next';
import { HydrationGate } from '@/composition/providers/HydrationGate';
import { Pipeline } from '@/composition/data/ui/Pipeline';
import { PageHeader } from '@/shared/components/PageHeader';

export const metadata: Metadata = {
  title: 'Pipeline | Pippin',
};

/** The view (search, filters, sort) is in the query string, which the content reads (`readPipelineView`). */
export default function PipelinePage() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Pipeline" />
      <HydrationGate>
        <Pipeline />
      </HydrationGate>
    </div>
  );
}
