'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, FileSliders, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/shared/components/PageHeader';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { downloadFile } from '@/shared/lib/download-file';
import { formatDate } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { boardPack } from './board-pack';

type Props = Parameters<typeof boardPack>[0] & {
  onBack: () => void;
  returnToReview: boolean;
  workbook: ReactNode;
  exportProblem: () => string | null;
};

export default function BoardPackView({ onBack, returnToReview, workbook, exportProblem, ...input }: Props) {
  const [day, setDay] = useState(input.day);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const root = useRef<HTMLElement>(null);
  useEffect(() => { root.current?.focus(); }, []);
  const pack = boardPack({ ...input, day });
  const dates = [...new Set([input.today, day, ...input.reviews.map(review => review.reviewDate)])].sort().reverse();
  const problem = exportProblem();
  async function slides() {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      const { presentation } = await import('./board-presentation');
      const bytes = await presentation(pack);
      const message = exportProblem();
      if (message) {
        toast.error(message);
        return;
      }
      downloadFile('board-pack-' + pack.today + '.pptx', new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      }));
    } catch {
      toast.error('Could not prepare the slides. Try again or print the pack.');
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return (
    <article ref={root} aria-label="Board pack" tabIndex={-1} className="@container mx-auto max-w-5xl space-y-5 wrap-anywhere outline-hidden print:space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        {returnToReview ? <Button variant="ghost" asChild><Link href="/portfolio/review"><ArrowLeft />Back to review</Link></Button>
          : <Button variant="ghost" onClick={onBack}><ArrowLeft />Back to meeting</Button>}
        {!problem && (
          <div className="flex flex-wrap items-center gap-2">
            <Button className="h-auto min-h-10 whitespace-normal" variant="outline" onClick={() => window.print()}><Printer />Print or save PDF</Button>
            {workbook}
            <Button className="h-auto min-h-10 whitespace-normal" aria-busy={busy} disabled={busy} onClick={event => { if (event.detail <= 1) void slides(); }}>
              <FileSliders />{busy ? 'Preparing slides…' : 'PowerPoint'}
            </Button>
          </div>
        )}
      </div>
      <PageHeader title="Portfolio Review" label={<span className="text-sm font-semibold text-muted-foreground">Board pack</span>} />
      {problem ? <p role="alert">{problem}</p> : (
        <>
          <section className="break-inside-avoid rounded-xl border bg-card p-4 shadow-xs md:p-6 print:p-3">
            <p className="text-sm font-medium text-muted-foreground">{pack.name} · {formatDate(pack.today)}</p>
            <dl className="my-4 grid grid-cols-1 gap-4 @min-[21rem]:grid-cols-2 @min-[39rem]:grid-cols-4 print:grid-cols-4 print:gap-1">
              {pack.metrics.map(metric => (
                <div key={metric.label}>
                  <dt className="text-sm text-muted-foreground">{metric.label}</dt>
                  <dd className="mt-1 text-2xl @min-[28rem]:text-3xl font-semibold tracking-tight text-primary tabular-nums print:text-2xl">{metric.value}</dd>
                </div>
              ))}
            </dl>
            <p className="border-t pt-3 text-sm">{pack.coverage}</p>
          </section>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex max-w-full flex-wrap items-center gap-2 text-sm font-medium print:hidden">
              Minutes for
              <select value={day} className="h-10 max-w-full rounded-md border bg-background px-2 text-base" onChange={event => setDay(event.target.value)}>
                {dates.map(date => <option key={date} value={date}>{formatDate(date)}</option>)}
              </select>
            </label>
            <p className="text-sm text-muted-foreground" role="status">
              {pack.decisions} recorded {pack.decisions === 1 ? 'decision' : 'decisions'} on {formatDate(day)}
            </p>
          </div>
          {pack.groups.map(group => (
            <section key={group.title} aria-label={group.title} className="rounded-xl border bg-card p-4 md:p-6 print:border-none print:p-0">
              <div className="break-after-avoid">
                <SectionHeader title={group.title} className="mb-1" />
                <p className="mb-3 text-sm text-muted-foreground print:mb-1 print:text-xs">{group.caption}</p>
              </div>
              <ol className="divide-y">
                {group.rows.map((row, i) => (
                  <li key={i} className="grid break-inside-avoid gap-1 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,24%)] print:grid-cols-[1fr_22%] print:py-1.5 print:text-xs">
                    <div className="font-semibold">{row.href ?
                      <Link className="underline decoration-border underline-offset-4 hover:decoration-current print:no-underline"
                        target="_blank" rel="noopener" prefetch={false} href={row.href}>{row.title}<span className="sr-only"> (opens in a new tab)</span></Link>
                      : row.title}</div>
                    <p className="font-semibold text-primary tabular-nums sm:text-right print:text-right">{row.value}</p>
                    <p className="whitespace-pre-line text-muted-foreground sm:col-span-2 print:col-span-2">{row.context}</p>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </>
      )}
    </article>
  );
}
