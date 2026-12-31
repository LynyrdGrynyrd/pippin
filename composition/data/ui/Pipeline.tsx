'use client';

import { lazy, Suspense, useState } from 'react';
import { Download, UserRoundPen, X } from 'lucide-react';
import { useStore } from '@/composition/store';
import { dataProblem } from '@/composition/data/data-problem';
import type { SelectionProps } from '@/modules/projects/ui/ProjectGridView';
import type { PrismProject } from '@/modules/projects/model';
import { PipelinePageContent } from '@/modules/projects/ui/PipelinePageContent';
import { allows } from '@/platform/auth/permissions';
import { Button } from '@/shared/ui/button';

const AssignPeopleDialog = lazy(() => import('./AssignPeopleDialog'));

function SelectionActions({ selected, clear, exportCsv }: SelectionProps) {
  const canEdit = useStore((s) => allows(s.viewerRole, 'edit:projects'));
  const [review, setReview] = useState<PrismProject[] | null>(null);
  return (
    <div role="group" id="selection-actions" tabIndex={-1} aria-label="Selection actions" className="sticky bottom-3 z-30 mx-auto mt-3 flex w-fit max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border bg-card p-2 shadow-lg sm:gap-3 print:hidden">
      <Button variant="ghost" size="sm" className="px-2" aria-label="Clear selection" onClick={clear}>
        <X aria-hidden="true" />
      </Button>
      <span role="status" className="mr-1 text-sm font-medium tabular-nums">{selected.length} selected</span>
      <Button variant="outline" size="sm" className="px-2" aria-label="Export selected to CSV" onClick={exportCsv}>
        <Download aria-hidden="true" />
        <span className="hidden sm:inline">Export selected to CSV</span>
      </Button>
      {canEdit && (
        <Button size="sm" className="px-2" aria-label="Assign people" onClick={() => setReview(selected)}>
          <UserRoundPen className="hidden sm:inline" aria-hidden="true" />
          <span>Assign<span className="hidden sm:inline"> people</span></span>
        </Button>
      )}
      {canEdit && review && (
        <Suspense fallback={<span role="status">Opening…</span>}>
          <AssignPeopleDialog projects={review} close={(saved) => { setReview(null); if (saved) clear(); }} />
        </Suspense>
      )}
    </div>
  );
}

export function Pipeline() {
  return <PipelinePageContent exportProblem={dataProblem} SelectionActions={SelectionActions} />;
}
