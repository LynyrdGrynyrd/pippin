'use client';

import Link from 'next/link';
import { useStore } from '@/composition/store';
import { holdText } from '@/modules/gates/ui/gate-review-meta';
import { useGateReviews } from '@/modules/gates/ui/GateConditions';
import { upcomingGates } from '@/modules/portfolio/model/upcoming-gates';
import type { PrismProject } from '@/modules/projects/model';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { formatDate, todayIso } from '@/shared/lib/format-utils';
import { Card, CardContent, CardHeader } from '@/shared/ui/card';

const DAYS = 30;

/** Dashboard card: the gate reviews planned for the coming weeks, soonest first. */
export function UpcomingGatesCard({ projects }: { projects: PrismProject[] }) {
  const { reviews, hydrated } = useGateReviews();
  const viewer = useStore((state) => state.viewer);
  const failed = useStore((state) => state.loadFailures.includes('gateReviews'));
  const gates = upcomingGates(projects, todayIso(), DAYS, reviews);
  if (!hydrated || failed) return <p role="status">{failed ? 'Upcoming gate reviews unavailable.' : 'Loading gate reviews…'}</p>;
  const title = `${gates.length === 0 ? 'No' : gates.length} gate ${gates.length === 1 ? 'review' : 'reviews'} in the next ${DAYS} days`;
  return (
    <Card className="border-border/60 shadow-sm break-inside-avoid">
      <CardHeader>
        <SectionHeader title={title} />
      </CardHeader>
      {gates.length > 0 && (
        <CardContent>
          <ul aria-label="Upcoming gate reviews" className="divide-y divide-border">
            {gates.map(({ project, gate, date, hold }) => (
              <li key={project.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                <Link href={`/pipeline/${project.id}`} className="font-medium hover:underline">
                  {project.name}
                </Link>
                <span className="text-sm text-muted-foreground wrap-anywhere">
                  Gate {gate} · {hold ? holdText(hold) : formatDate(date)}
                  {hold?.ownerId && hold.ownerId === viewer?.id && ' · Assigned to me'}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}
