'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { ArrowRight, Bell } from 'lucide-react';
import { useStore } from '@/composition/store';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { formatDate, todayIso } from '@/shared/lib/format-utils';
import { BROWSER_REVIEWER, discussion, notifications } from '@/modules/gates/model/discussion';
import { byRecorded } from '@/modules/gates/model/gate-review';
import { ReviewQueue } from './ReviewQueue';

export function ReviewInbox({ incomplete = false }: { incomplete?: boolean }) {
  const projects = useStore((s) => s.prismProjects);
  const reviews = useStore((s) => s.gateReviews);
  const member = useStore((s) => s.viewer?.id ?? BROWSER_REVIEWER);
  const unavailable = useStore((s) => !s.isGateReviewsHydrated || s.viewerRole === 'viewer'
    || s.loadFailures.includes('projects') || s.loadFailures.includes('gateReviews'));
  const items = useMemo(() => {
    if (incomplete || unavailable) return [];
    const latest = new Map<string, string>();
    const withEntries = projects.filter((project) => project.gateDiscussion?.length);
    if (!withEntries.length) return [];
    for (const review of reviews.toSorted(byRecorded)) latest.set(review.projectId, review.id);
    return withEntries.flatMap((project) =>
      notifications(discussion(project, latest.get(project.id) ?? null), member).map((entry) => ({
        project, entry, due: entry.action.kind === 'request' ? entry.action.due : undefined,
      }))).toSorted((a, b) => (a.due ?? 'z').localeCompare(b.due ?? 'z') || b.entry.at.localeCompare(a.entry.at));
  }, [projects, reviews, member, unavailable, incomplete]);
  if (!items.length) return null;
  const today = todayIso();
  return (
    <section aria-label="Review inbox" className="rounded-xl border bg-card p-4 print:hidden">
      <SectionHeader title={`Review inbox (${items.length})`} className="mb-1" />
      <ReviewQueue entries={items} noun="notifications" label="Review notifications">
        {({ project, entry, due }) => {
          const { action } = entry;
          const label = action.kind === 'comment' ? 'Mentioned you' : action.kind === 'changes'
            ? 'Changes requested' : action.kind === 'approve' ? 'Proposal approved' : 'Review requested';
          return (
            <li key={project.id + '/' + entry.id}>
              <Link href={`/pipeline/${encodeURIComponent(project.id)}#discussion-${encodeURIComponent(entry.id)}`}
                className="flex items-center gap-3 rounded-sm py-3 text-sm hover:underline">
                <Bell aria-hidden="true" className="size-4 shrink-0 text-info" />
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 wrap-anywhere">
                  <strong>{project.name} · Gate {entry.gate}</strong>
                  <span>{entry.author.name} · {label}</span>
                  {due && <StatusBadge tone={due < today ? 'danger' : 'info'}>{due < today ? 'Overdue' : 'Due'} {formatDate(due)}</StatusBadge>}
                  {'text' in action && <span className="line-clamp-2 basis-full text-muted-foreground">{action.text}</span>}
                </span>
                <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
            </li>
          );
        }}
      </ReviewQueue>
    </section>
  );
}
