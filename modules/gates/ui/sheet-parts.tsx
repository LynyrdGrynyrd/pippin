import type { ReactNode } from 'react';
import { Check, Printer } from 'lucide-react';
import type { GateReviewRecord } from '@/modules/gates/model/gate-review';
import type { PrismProject } from '@/modules/projects/model';
import { ProjectHeader } from '@/modules/projects/ui/ProjectHeader';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

/**
 * A printed page about a project: the project's header on screen, then one letter-wide sheet that
 * prints as it looks. The page names today's project. A recorded decision prints the details
 * the meeting saw, and identifies current details if the record predates that snapshot.
 */
export function Sheet({ project, heading, review, children }: { project: PrismProject; heading: string; review?: GateReviewRecord; children: ReactNode }) {
  const recorded = review?.snapshot?.projectHeader;
  const { name, description, lead, sponsor } = recorded ?? project;
  return (
    <>
      <ProjectHeader
        project={project}
        current="one-pager"
        actions={
          <Button data-tour="print" size="sm" onClick={() => window.print()}>
            <Printer className="mr-1 h-4 w-4" aria-hidden="true" />
            Print
          </Button>
        }
      />
      <article className="mx-auto mt-6 flex max-w-[7.5in] flex-col gap-5 text-sm not-print:@container wrap-anywhere print:mt-0 print:gap-1.5 print:text-xs print:leading-tight">
        <header className="flex flex-col gap-1 print:gap-0.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{heading}</p>
          {review && !recorded && <p className="text-xs text-muted-foreground">Current project details</p>}
          <p className="text-2xl font-bold print:text-xl">{name}</p>
          {description && <p className="line-clamp-2">{description}</p>}
          <p className="text-xs text-muted-foreground">
            {[lead && `Lead: ${lead}`, sponsor && `Sponsor: ${sponsor}`].filter(Boolean).join(' · ')}
          </p>
        </header>
        {children}
      </article>
    </>
  );
}

/** A titled part of the sheet, kept on one page. */
export function SheetSection({ id, title, busy, children }: { id: string; title: string; busy?: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={id} aria-busy={busy} className="break-inside-avoid">
      <SectionHeader id={id} title={title} className="print:mb-0.5 print:text-sm" />
      {children}
    </section>
  );
}

/** The figures, three to a row, so today's sit beside the gate's. On paper a figure shares its label's line. */
export function SheetNumbers({ numbers, className }: { numbers: readonly { term: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-3 gap-x-4 gap-y-3 @max-[16rem]:grid-cols-1 print:grid-cols-[5fr_7fr_6fr] print:gap-x-5 print:gap-y-0.5', className)}>
      {numbers.map(({ term, value }) => (
        <div key={term} className="print:flex print:flex-wrap print:items-baseline print:justify-between print:gap-x-2">
          <dt className="text-xs text-muted-foreground">{term}</dt>
          <dd className="font-semibold tabular-nums sm:text-lg print:text-sm">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Label and value rows; a row without a value leaves a line to write on. */
export function SheetFacts({ facts, className }: { facts: readonly { term: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 @max-[16rem]:grid-cols-1 print:gap-y-1', className)}>
      {facts.map(({ term, value }) => (
        <div key={term} className="contents">
          <dt className="font-medium">{term}</dt>
          {value === null ? <dd className="min-h-5 border-b border-foreground/40" /> : <dd className="min-w-0">{value}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** A box to tick on paper, or ticked when the decision is recorded. */
export function Box({ checked = false }: { checked?: boolean }) {
  return (
    <span aria-hidden="true" className="mt-0.5 inline-flex size-3.5 shrink-0 items-center justify-center border border-foreground">
      {checked && <Check className="size-3" strokeWidth={3} />}
    </span>
  );
}
