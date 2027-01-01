import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import type { PrismProject } from '@/modules/projects/model';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { proposalLine, sourceLine } from './meeting-evidence';

export function MeetingEvidence({ project, previous, today }: { project: PrismProject; previous: string | null; today: string }) {
  const proposal = proposalLine(project, previous, today);
  const sources = sourceLine(project);
  if (!proposal && !sources) return null;
  return (
    <ul aria-label="Review evidence" className="divide-y rounded-lg border bg-card px-4 text-sm">
      {[proposal, sources].map((line) => line && (
        <li key={line.href} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 wrap-anywhere">
          <StatusBadge tone={line.tone} className="max-w-full whitespace-normal">{line.value}</StatusBadge>
          <span className="min-w-0 flex-auto">{line.context}</span>
          <Link className="inline-flex min-h-8 items-center gap-1 font-medium underline underline-offset-4 print:hidden"
            href={line.href} target="_blank" rel="noopener" prefetch={false}>
            {line === proposal ? 'Review proposal' : 'Check sources'}
            <span className="sr-only"> (opens in a new tab)</span>
            <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
