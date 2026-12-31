'use client';

import Link from 'next/link';
import { useStore } from '@/composition/store';
import { holdText } from '@/modules/gates/ui/gate-review-meta';
import { useGateReviews } from '@/modules/gates/ui/GateConditions';
import { ReviewQueue } from '@/modules/gates/ui/ReviewQueue';
import { upcomingGates } from '@/modules/portfolio/model/upcoming-gates';
import type { PrismProject } from '@/modules/projects/model';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { formatDate, todayIso } from '@/shared/lib/format-utils';
import { Card, CardContent, CardHeader } from '@/shared/ui/card';

const DAYS = 30;

/** Dashboard card: the gate reviews planned for the coming weeks, soonest first. */
export function UpcomingGatesCard({ projects, incomplete = false }: { projects: PrismProject[]; incomplete?: boolean }) {
  const { reviews, hydrated } = useGateReviews();
  const viewer = useStore((state) => state.viewer);
  const failed = useStore((state) => state.loadFailures.includes('gateReviews')) || incomplete;
  const gates = upcomingGates(projects, todayIso(), DAYS, reviews);
  if (!hydrated || failed) return <p role="status">{failed ? 'Upcoming gate reviews unavailable.' : 'Loading gate reviews…'}</p>;
  const title = `${gates.length === 0 ? 'No' : gates.length} gate ${gates.length === 1 ? 'review' : 'reviews'} in the next ${DAYS} days`;
  return (
    <Card className="border-border/60 break-inside-avoid">
      <CardHeader className="p-4 sm:px-5">
        <SectionHeader title={title} className="mb-0" />
      </CardHeader>
      {gates.length > 0 && (
        <CardContent className="px-4 pb-4 sm:px-5">
          <ReviewQueue entries={gates} label="Upcoming gate reviews" noun="upcoming reviews">
            {({ project, gate, date, hold }) => (
              <li key={project.id} className="flex break-inside-avoid flex-col gap-1 py-2 wrap-anywhere first:pt-0 last:pb-0">
                <Link href={`/pipeline/${project.id}`} prefetch={false} className="w-fit max-w-full font-medium underline-offset-4 hover:underline">
                  {project.name}
                </Link>
                <span className="text-sm text-muted-foreground wrap-anywhere">
                  Gate {gate} · {hold ? holdText(hold) : formatDate(date)}
                  {hold?.ownerId && hold.ownerId === viewer?.id && ' · Assigned to me'}
                </span>
              </li>
            )}
          </ReviewQueue>
        </CardContent>
      )}
    </Card>
  );
}
