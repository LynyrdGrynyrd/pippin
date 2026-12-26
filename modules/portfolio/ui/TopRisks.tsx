'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { STATUS_TONE } from '@/shared/components/status-tone';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/lib/utils';
import { formatDate, todayIso } from '@/shared/lib/format-utils';
import { isActiveProject, openRisksAcross, type PrismProject } from '@/modules/projects/model';
import { RiskBandBadge } from '@/modules/projects/ui/risks/RiskBandBadge';

const SHOWN = 5;

/** The most severe open risks of the open projects, each with its project. */
export function TopRisks({ projects }: { projects: PrismProject[] }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const open = openRisksAcross(projects.filter(isActiveProject));
  if (open.length === 0) return <p className="text-sm text-muted-foreground">No open risks.</p>;

  const today = todayIso();
  const DueIcon = STATUS_TONE.warning.Icon;
  const rest = open.slice(SHOWN);
  const overdue = rest.filter(({ risk }) => risk.reviewDate !== undefined && risk.reviewDate < today).length;
  const dueToday = rest.filter(({ risk }) => risk.reviewDate === today).length;
  const due = [overdue && `${overdue} overdue`, dueToday && `${dueToday} due today`].filter(Boolean).join(' · ');
  const summary = (
    <>
      <span>{rest.length} more open {rest.length === 1 ? 'risk' : 'risks'}</span>
      {due && (
        <span className={cn('inline-flex items-center gap-1 text-xs', STATUS_TONE.warning.text)}>
          <DueIcon className="size-3 shrink-0" aria-hidden="true" />
          {due}
        </span>
      )}
    </>
  );

  const row = ({ project, risk }: (typeof open)[number]) => (
    <li key={`${project.id}:${risk.id}`} className="flex flex-col gap-1 py-2 wrap-anywhere">
      <div className="flex flex-wrap items-center gap-2">
        <RiskBandBadge risk={risk} />
        <span className="font-medium">{risk.title}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        <Link href={`/pipeline/${project.id}`} className="font-medium text-foreground hover:underline">
          {project.name}
        </Link>
        {risk.owner && ` · Owner ${risk.owner}`}
      </p>
      {risk.reviewDate !== undefined && (risk.reviewDate <= today ? (
        <p className={cn('flex items-center gap-1 text-xs', STATUS_TONE.warning.text)}>
          <DueIcon className="size-3 shrink-0" aria-hidden="true" />
          Review due {formatDate(risk.reviewDate)} · {risk.reviewDate === today ? 'Today' : 'Overdue'}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Review {formatDate(risk.reviewDate)}</p>
      ))}
    </li>
  );

  return (
    <div className="flex flex-col gap-2">
      <ol aria-label="Top risks" className="flex flex-col divide-y">
        {open.slice(0, SHOWN).map(row)}
      </ol>
      {rest.length > 0 && (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-auto justify-start py-2 whitespace-normal print:hidden"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((value) => !value)}
          >
            <ChevronDown className={cn(expanded && 'rotate-180')} aria-hidden="true" />
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-left">{summary}</span>
          </Button>
          <ol id={listId} aria-label="More open risks" start={SHOWN + 1} hidden={!expanded} className="divide-y print:hidden">
            {expanded && rest.map(row)}
          </ol>
          {/* Keep the printed dashboard to the five most severe risks, even with the list open. */}
          <p className="hidden flex-wrap items-center gap-x-3 text-xs print:flex">{summary}</p>
        </>
      )}
    </div>
  );
}
