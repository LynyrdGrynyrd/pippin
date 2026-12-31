'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { DEADLINES, gateActionsCsv, openGateActions, type GateAction } from '@/modules/gates/model/gate-actions';
import type { GateReviewRecord } from '@/modules/gates/model/gate-review';
import type { PrismProject } from '@/modules/projects/model';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge, type StatusTone } from '@/shared/components/StatusBadge';
import { downloadCsv } from '@/shared/lib/download-csv';
import { formatDate, todayIso } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { reviewSheetPath } from './gate-review-meta';

const tones: Record<GateAction['status'], StatusTone> = {
  Overdue: 'danger', 'Due today': 'warning', Upcoming: 'info', 'No date': 'neutral',
};

export function GateActions({ projects, reviews, exportProblem }: {
  projects: PrismProject[];
  reviews: GateReviewRecord[];
  exportProblem: () => string | null;
}) {
  const today = todayIso();
  const actions = useMemo(() => openGateActions(projects, reviews, today), [projects, reviews, today]);
  const [query, setQuery] = useState('');
  const [deadline, setDeadline] = useState('');
  const search = query.trim().toLowerCase();
  const shown = actions.filter((a) => (!deadline || a.status === deadline)
    && [a.project.name, a.task, a.kind, a.owner, a.milestone].join(' ').toLowerCase().includes(search));

  function exportShown() {
    const problem = exportProblem();
    if (problem) {
      toast.error(problem);
      return;
    }
    downloadCsv('pippin-gate-actions-' + today + '.csv', gateActionsCsv(shown));
  }

  return (
    <section aria-label="Open gate actions" className="space-y-4 rounded-lg border bg-card p-4 @min-[40rem]:p-6 print:border-none print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionHeader title="Open gate actions" className="mb-0 flex-1" />
        <Button variant="outline" size="sm" className="h-auto min-h-10 max-w-full whitespace-normal print:hidden"
          onClick={exportShown} disabled={!shown.length}>
          <Download aria-hidden="true" /> Export actions to CSV
        </Button>
      </div>
      {actions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Input type="search" aria-label="Search gate actions" placeholder="Project, owner or action"
            className="min-w-0 flex-1 basis-64" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select aria-label="Action deadline" className="h-10 max-w-full rounded-md border bg-background px-2 text-base"
            value={deadline} onChange={(e) => setDeadline(e.target.value)}>
            <option value="">All deadlines</option>
            {DEADLINES.map((label) => <option key={label}>{label}</option>)}
          </select>
          {(query || deadline) && <Button variant="ghost" onClick={() => { setQuery(''); setDeadline(''); }}>Clear filters</Button>}
        </div>
      )}
      <p role="status" className="text-sm text-muted-foreground">
        {!actions.length ? 'No open gate actions.' : !shown.length ? 'No matching actions.' :
          shown.length + ' of ' + actions.length + ' open ' + (actions.length === 1 ? 'action' : 'actions') + ' across all review dates.'}
        <span className="hidden print:inline">{[deadline, query.trim()].filter(Boolean).map((term) => ' · ' + term).join('')}</span>
      </p>
      <ul className="divide-y">
        {shown.map((action) => <ActionRow key={JSON.stringify([action.review.id, action.conditionId])} action={action} />)}
      </ul>
    </section>
  );
}

function ActionRow({ action }: { action: GateAction }) {
  const { project, review, task, milestone, kind, owner, due, status } = action;
  return (
    <li className="grid grid-cols-1 break-inside-avoid gap-3 py-4 text-sm @min-[48rem]:grid-cols-[minmax(0,1fr)_12rem_12rem] print:grid-cols-[minmax(0,1fr)_9rem_8rem]">
      <div className="min-w-0 space-y-1">
        <p className="text-xs font-medium text-muted-foreground">{kind} · Gate {review.gateNumber} · {formatDate(review.reviewDate)}</p>
        <h3 className="text-base font-semibold">
          <Link href={'/pipeline/' + encodeURIComponent(project.id)} target="_blank" rel="noopener"
            className="text-primary underline-offset-4 hover:underline">
            {project.name}<span className="sr-only"> (opens in a new tab)</span>
          </Link>
        </h3>
        <p>{task ? (kind === 'Hold review' ? 'Reopen when ' : '') + task : 'Reopening test not recorded.'}</p>
        {milestone && <p className="text-muted-foreground">Customer milestone · {milestone}</p>}
      </div>
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{owner ?? 'Owner not recorded'}</p>
        <Link href={reviewSheetPath(project.id, review.id)} target="_blank" rel="noopener"
          className="inline-flex items-center gap-1 text-primary underline underline-offset-4 print:hidden">
          Recorded gate sheet <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="sr-only"> for {project.name} (opens in a new tab)</span>
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-2 @min-[48rem]:flex-col @min-[48rem]:items-start">
        <StatusBadge tone={tones[status]}>{status}</StatusBadge>
        {due && <time dateTime={due}>Due {formatDate(due)}</time>}
      </div>
    </li>
  );
}
