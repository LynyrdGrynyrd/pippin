import Link from 'next/link';
import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { holdText } from '@/modules/gates/ui/gate-review-meta';
import { SignalList } from '@/modules/gates/ui/SignalList';
import { useGateAgenda } from '@/modules/gates/ui/use-gate-monitor';
import { PS_DISCLAIMER } from '@/modules/prism/model';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { NO_VALUE } from '@/shared/lib/format-utils';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

const SHORT_LIST = 4;
type Entries = ReturnType<typeof useGateAgenda>['flagged'];

function ReviewItem({ project, signals, gate, hold }: Entries[number]) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? signals : signals.slice(0, 1);
  const more = signals.length - 1;
  const Chevron = expanded ? ChevronUp : ChevronDown;
  return (
    <li className="grid break-inside-avoid items-start gap-x-4 gap-y-1 py-2 wrap-anywhere md:grid-cols-[minmax(0,5fr)_minmax(0,2fr)_minmax(0,5fr)] print:grid-cols-[5fr_2fr_5fr] print:gap-x-2 print:py-0.5">
      <Link href={`/pipeline/${project.id}/one-pager`} prefetch={false}
        className="w-fit max-w-full rounded-sm font-medium underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring print:no-underline">
        <span className="text-muted-foreground">Gate {gate}</span><span className="sr-only"> sheet for </span><span aria-hidden="true"> · </span>{project.name}
      </Link>
      <span className="text-muted-foreground"><span className="sr-only max-md:not-print:not-sr-only">Lead </span>{project.lead || NO_VALUE}</span>
      <div className="flex flex-wrap items-start justify-between gap-x-2">
        {hold && <p className="basis-full">{holdText(hold)}</p>}
        <SignalList items={visible} label={`Signals for ${project.name}`} className="min-w-0 print:text-xs" />
        {more > 0 && (
          <>
            <Button variant="ghost" size="sm" className="h-7 px-1 text-xs print:hidden" aria-expanded={expanded}
              aria-label={expanded ? `Fewer signals for ${project.name}` : `${more} more ${more === 1 ? 'signal' : 'signals'} for ${project.name}`}
              onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Fewer' : `+${more} more`}<Chevron aria-hidden="true" />
            </Button>
            {!expanded && <span className="hidden print:inline">+{more} more</span>}
          </>
        )}
        {visible.some((s) => s.kind === 'ps-drop') && (
          <p className="mt-1 basis-full text-xs italic text-muted-foreground">{PS_DISCLAIMER}</p>
        )}
      </div>
    </li>
  );
}

/** Keep the short pack compact. Expanding a review includes its other signals in print too. */
export function ReviewAgenda({ entries }: { entries: Entries }) {
  const [all, setAll] = useState(false);
  if (!entries.length) return null;
  const extra = entries.length - SHORT_LIST;
  return (
    <section aria-labelledby="review-agenda" className="text-sm print:text-xs">
      <SectionHeader id="review-agenda" title={`Gate agenda (${entries.length})`} className="mb-2 break-after-avoid print:mb-1" />
      <div aria-hidden="true" className="hidden grid-cols-[5fr_2fr_5fr] gap-x-4 text-xs font-medium text-muted-foreground md:grid print:grid print:gap-x-2">
        <span>Next gate and project</span><span>Lead</span><span>Reason for review</span>
      </div>
      {/* One review up front on narrow screens leaves the ranking in reach. Print the same pack at every width. */}
      <ul className={cn('divide-y', !all && 'max-md:not-print:[&>li:not(:first-child)]:hidden')}>
        {(all ? entries : entries.slice(0, SHORT_LIST)).map((entry) => <ReviewItem key={entry.project.id} {...entry} />)}
      </ul>
      {entries.length > 1 && (
        <>
          <Button variant="outline" size="sm" className={cn('mt-1 print:hidden', extra <= 0 && 'md:hidden')} aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Show fewer reviews' : `Show all ${entries.length} reviews`}
          </Button>
          {!all && extra > 0 && <p className="hidden print:block">Showing {SHORT_LIST} of {entries.length} reviews.</p>}
        </>
      )}
    </section>
  );
}
