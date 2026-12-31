'use client';

import Link from 'next/link';
import { useState } from 'react';
import { byRecorded, type GateReviewRecord } from '@/modules/gates/model/gate-review';
import type { PrismProject } from '@/modules/projects/model';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { formatDate, todayIso } from '@/shared/lib/format-utils';
import { cn } from '@/shared/lib/utils';
import { decisionText, GATE_REVIEW_DECISION_META, handoffText, reviewSheetPath } from './gate-review-meta';

/** Use the recorded facts, including the name and conditions as they stood at the gate. */
export function DecisionEntry({ review, project }: { review: GateReviewRecord; project: PrismProject | undefined }) {
  const meta = GATE_REVIEW_DECISION_META[review.decision];
  const name = review.snapshot?.projectHeader?.name || project?.name || 'Unavailable project';
  const followUp = handoffText(review);
  return (
    <article className="space-y-2 break-inside-avoid py-4 wrap-anywhere print:py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-1 text-sm font-medium', meta.badgeClass)}>
          {meta.icon()} {decisionText(review)}
        </span>
        <h3 className="text-lg font-semibold">{name}</h3>
      </div>
      <p className="text-sm text-muted-foreground">
        Gate {review.gateNumber} · {formatDate(review.reviewDate)}
        {review.decidedBy && ' · Decided by ' + review.decidedBy}
        {review.recordedBy && ' · Recorded by ' + review.recordedBy}
      </p>
      <p className="whitespace-pre-line">{review.rationale}</p>
      {review.minutesSummary && <p className="whitespace-pre-line">{review.minutesSummary}</p>}
      {followUp && <p className="font-medium">{followUp}</p>}
      {review.nextGateDate && <p>Next gate · {formatDate(review.nextGateDate)}</p>}
      {!!review.conditions?.length && (
        <ul aria-label="Agreed conditions" className="space-y-1 border-l-2 pl-3">
          {review.conditions.map((condition) => (
            <li key={condition.id}>
              <span className="font-medium">{condition.text}</span> · {condition.owner} · Due {formatDate(condition.dueDate)}
            </li>
          ))}
        </ul>
      )}
      {project && (
        <Link href={reviewSheetPath(project.id, review.id)} target="_blank" rel="noopener" className="inline-block text-sm font-medium text-primary underline underline-offset-4 print:hidden">
          Recorded gate sheet<span className="sr-only"> for {name} (opens in a new tab)</span>
        </Link>
      )}
    </article>
  );
}

/** A day's minutes include decisions from project pages as well as the meeting. */
export function DecisionMinutes({ projects, reviews, initialDay, onDayChange }: { initialDay?: string; onDayChange?: (date: string) => void; projects: PrismProject[]; reviews: GateReviewRecord[] }) {
  const today = todayIso();
  const [day, setDay] = useState(initialDay ?? today);
  const dates = [...new Set([today, day, ...reviews.map((review) => review.reviewDate)])].sort().reverse();
  const entries = reviews.filter((review) => review.reviewDate === day).toSorted(byRecorded);
  const byId = new Map(projects.map((project) => [project.id, project]));
  return (
    <section aria-label="Decision minutes" className="rounded-lg border bg-card px-4 py-3 sm:px-6 print:border-none print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionHeader className="mb-0 flex-1" title="Decision minutes" />
        <select aria-label="Review date" className="h-10 max-w-full rounded-md border bg-background px-2 text-base print:hidden" value={day} onChange={(e) => { setDay(e.target.value); onDayChange?.(e.target.value); }}>
          {dates.map((date) => <option key={date} value={date}>{date === today && 'Today · '}{formatDate(date)}</option>)}
        </select>
      </div>
      <p className="my-2 text-sm text-muted-foreground" role="status">
        {entries.length ? entries.length + (entries.length === 1 ? ' decision' : ' decisions') : 'No decisions'} across the portfolio on {formatDate(day)}.
      </p>
      <div className="divide-y">
        {entries.map((review) => <DecisionEntry key={review.id} project={byId.get(review.projectId)} review={review} />)}
      </div>
    </section>
  );
}
