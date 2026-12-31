import Link from 'next/link';
import { Download } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useStore } from '@/composition/store';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { downloadCsv } from '@/shared/lib/download-csv';
import { todayIso } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { dataProblem } from '../data-problem';
import { reconciliationCsv, type Receipt, type Reconciliation } from '../migration/reconciliation';
import { countsText } from './CsvUpdateContent';

export function MigrationReport({ review, receipt, disabled }: {
  review: Reconciliation;
  receipt?: Receipt;
  disabled: boolean;
}) {
  function download() {
    const problem = dataProblem();
    if (problem) {
      toast.error(problem);
      return;
    }
    const at = receipt?.at ?? new Date().toISOString();
    downloadCsv(`pippin-reconciliation-${receipt ? 'saved' : 'draft'}-${todayIso()}.csv`, reconciliationCsv(review, at, receipt));
  }
  return (
    <Button size="sm" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere print:hidden" disabled={disabled} onClick={download}>
      <Download aria-hidden />Download reconciliation CSV
    </Button>
  );
}

export function MigrationReceipt({ receipt, problem }: { receipt: Receipt; problem: string | null }) {
  const { review, results, added, updated, unchanged } = receipt;
  const heading = useId();
  const region = useRef<HTMLElement>(null);
  const [limit, setLimit] = useState(20);
  const projects = useStore((s) => s.prismProjects);
  const current = new Map(projects.map((project) => [project.id, project.updatedAt]));
  const entries = [...results.values()];
  const changed = entries.some(({ project }) => current.get(project.id) !== project.updatedAt);
  useEffect(() => { region.current?.focus(); }, []);

  return (
    <section tabIndex={-1} ref={region} aria-labelledby={heading} className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 text-sm wrap-anywhere">
      <SectionHeader id={heading} title="Import complete" className="mb-0" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatusBadge tone="success">{countsText([[updated, 'updated'], [added, 'added'], [unchanged, 'unchanged']])}</StatusBadge>
        <MigrationReport review={review} receipt={receipt} disabled={!!problem} />
      </div>
      <p>{review.selected} selected · {review.skippedInputs} skipped · {review.batch.skipped.length} left out · {review.batch.blanks.length} blank</p>
      {problem ? <p role="alert">{problem}</p> : (
        <>
          {changed && <StatusBadge tone="warning" className="self-start">Portfolio changed since import</StatusBadge>}
          <ul className="divide-y">
            {entries.slice(0, limit).map(({ project, result }) => (
              <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={project.id}>
                <span>{result} · {project.name}</span>
                {current.has(project.id) && (
                  <Link prefetch={false} className="font-medium text-primary underline underline-offset-4" aria-label={`Open ${project.name}`} href={`/pipeline/${project.id}`}>Open project</Link>
                )}
              </li>
            ))}
          </ul>
          {limit < entries.length && <Button variant="outline" onClick={() => setLimit(limit + 20)}>Show more projects</Button>}
        </>
      )}
      <p className="text-muted-foreground">Download this receipt before leaving or choosing more files. Imported sources stay with the projects.</p>
    </section>
  );
}
