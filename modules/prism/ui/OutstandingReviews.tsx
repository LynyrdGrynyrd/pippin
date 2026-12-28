'use client';

import { lazy, Suspense, useState } from 'react';
import Link from 'next/link';
import { useStore } from '@/composition/store';
import type { historyAtGate } from '@/modules/gates/model';
import { allows } from '@/platform/auth/permissions';
import { Button } from '@/shared/ui/button';

const ReviewForm = lazy(() => import('@/modules/gates/ui/PostLaunchReviewForm').then((mod) => ({ default: mod.PostLaunchReviewForm })));

export function OutstandingReviews({ projects }: { projects: ReturnType<typeof historyAtGate>['pending'] }) {
  const canEdit = useStore((s) => allows(s.viewerRole, 'edit:projects'));
  const [reviewing, setReviewing] = useState<string | null>(null);
  return (
    <>
      {projects.length > 0 && (
        <details className="rounded-md border px-3 py-2">
          <summary className="cursor-pointer font-medium">Awaiting a Final review · {projects.length}</summary>
          <p className="my-2">All open commercial projects at Post-Launch, across gates. Record misses as well as successes. A Final review completes the project.</p>
          <ul className="divide-y">
            {projects.map(({ id, name, initial }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0 wrap-anywhere">
                  <Link className="underline" prefetch={false} href={`/pipeline/${id}`}>{name}</Link>
                  {initial && <p className="text-muted-foreground">Initial review recorded</p>}
                </div>
                {canEdit && (
                  <Button className="print:hidden" size="sm" variant="outline" aria-label={`Record review for ${name}`} onClick={() => setReviewing(id)}>
                    Record review
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {/* A Final verdict removes its row before the save finishes. Keep the form open until it succeeds. */}
      {canEdit && reviewing !== null && (
        <Suspense fallback={<p role="status">Opening review…</p>}>
          <ReviewForm projectId={reviewing} open onOpenChange={(open) => { if (!open) setReviewing(null); }} />
        </Suspense>
      )}
    </>
  );
}
