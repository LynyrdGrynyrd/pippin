'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { ExternalLink, PenLine, Users } from 'lucide-react';
import { useStore } from '@/composition/store';
import { gateAsk, reviewGate, type GateReviewRecord } from '@/modules/gates/model';
import { DecisionEntry } from '@/modules/gates/ui/DecisionMinutes';
import { GateFacts } from '@/modules/gates/ui/GateFacts';
import { GateReviewDialog } from '@/modules/gates/ui/GateReviewDialog';
import type { PrismProject } from '@/modules/projects/model';
import { allows } from '@/platform/auth/permissions';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { formatCurrencyShort, formatDate, NO_VALUE, todayIso } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { MeetingEvidence } from './MeetingEvidence';
import type { staffingSchedule } from '@/modules/portfolio/model/capacity';

type Clashes = ReturnType<typeof staffingSchedule>['clashes'];

export function MeetingBrief({ project, gate, previous, changed, decision, clashes, hold }: {
  project: PrismProject;
  gate: number;
  previous: string | null;
  changed: boolean;
  decision: GateReviewRecord | undefined;
  clashes: Clashes;
  hold: string | undefined;
}) {
  const canDecide = useStore((s) => allows(s.viewerRole, 'edit:projects'));
  const [reviewing, setReviewing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const today = todayIso();
  const ask = gateAsk(project, gate, today);
  const projected = project.projectedGateDates?.[String(gate)];
  const current = !changed && reviewGate(project) === gate;
  // Keep the form mounted until it closes, including while the optimistic write changes the gate.
  return (
    <div ref={panel} tabIndex={-1} className="grid grid-cols-1 gap-3 rounded-md wrap-anywhere outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
      {(reviewing || current) && (
        <div className="space-y-4 rounded-lg border bg-card p-4 shadow-xs sm:p-5 print:shadow-none">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-[1_1_20rem]">
              <p className="text-sm font-medium text-primary">
                Gate {gate}{project.nextGateDate && ' · Review ' + formatDate(project.nextGateDate)}
                {projected && projected !== project.nextGateDate && " · Projected " + formatDate(projected)}
              </p>
              <h3 className="mt-1 text-2xl font-semibold tracking-tight xl:text-3xl">{project.name}</h3>
              <p className="mt-2 text-sm text-muted-foreground">Lead · {project.lead || NO_VALUE}{project.sponsor && ' · Sponsor · ' + project.sponsor}</p>
            </div>
            {ask && (
              <div className="rounded-md bg-primary/5 px-4 py-3">
                <p className="text-sm font-medium">Funding request</p>
                <p className="text-2xl font-semibold tabular-nums">{ask.money === null ? NO_VALUE : formatCurrencyShort(ask.money)}</p>
                <p className="text-sm text-muted-foreground">
                  {ask.money === null && 'Incomplete costs · '}To {ask.nextGate === null ? 'launch' : 'Gate ' + ask.nextGate}{ask.until && ' · ' + formatDate(ask.until)}
                </p>
              </div>
            )}
          </div>
          {hold && <p className="text-sm font-medium">{hold}</p>}
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {canDecide && (
              <GateReviewDialog projectId={project.id} gate={gate} onOpenChange={setReviewing} onFocusLost={() => panel.current?.focus()}
                trigger={<Button className="h-auto min-h-10 whitespace-normal"><PenLine aria-hidden="true" />Record decision</Button>} />
            )}
            <Button asChild variant="outline" className="h-auto min-h-10 whitespace-normal">
              <Link href={`/pipeline/${project.id}/one-pager`} target="_blank" rel="noopener" title="Open gate sheet in a new tab">
                Gate sheet<ExternalLink aria-hidden="true" />
              </Link>
            </Button>
            {!canDecide && <StatusBadge tone="neutral">View only</StatusBadge>}
          </div>
        </div>
      )}
      {!reviewing && (current ? (
        <>
          <MeetingEvidence project={project} previous={previous} today={today} />
          {clashes.length > 0 && (
            <div className="flex flex-wrap items-start gap-2 rounded-lg border p-3 text-sm">
              <StatusBadge tone="warning" icon={Users}>Staffing clash</StatusBadge>
              <ul className="space-y-1">
                {clashes.map(({ person, short, monday }) => (
                  <li key={person.id + monday}>{person.name} · {short} h short · Week of {formatDate(monday)}</li>
                ))}
              </ul>
              <Link href="/capacity" target="_blank" rel="noopener" className="ml-auto underline underline-offset-4 print:hidden">View capacity<span className="sr-only"> (opens in a new tab)</span></Link>
            </div>
          )}
          <GateFacts project={project} gate={gate} readOnly />
        </>
      ) : decision ? (
        <div className="rounded-lg border bg-card px-5">
          <p className="mt-4 text-sm font-medium" role="status">Decision recorded</p>
          <DecisionEntry project={project} review={decision} />
        </div>
      ) : (
        <p role="status">This gate has changed. Reopen the meeting to review the current agenda.</p>
      ))}
    </div>
  );
}
