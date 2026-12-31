'use client';

import Link from 'next/link';
import { FileSearch, FolderOpen, Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from '@/composition/store';
import type { PrismProject } from '@/modules/projects/model';
import { allows } from '@/platform/auth/permissions';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/ui/dialog';
import { readGateFiles, type GateFiles, type Input, type Source } from '../migration/gate-files';
import { choicesFor, migrationRequest, reviewedRows, selectedValue } from '../migration/review';
import { fieldName, shown } from './migration-format';
import { ReplaceAllDialog } from './ReplaceAllDialog';
import type { CsvUpdate, ImportProblems } from './replace-all-requests';

function exampleFiles() {
  return [
    new File([
      'Project Name,Current Stage,Estimated Development Cost (USD),Testing cost,Launch cost,Payoff PV,Pd,Pv,Pc\n' +
      'Harbor Weave,development,160000,90000,120000,1800000,85%,75%,60%',
    ], 'Estimates.csv'),
    new File(['Project: Harbor Weave\nDevelopment cost: $180,000\nLaunch cost: $120,000'], 'Minutes.txt'),
  ];
}

function SourceLink({ source }: { source: Source }) {
  return (
    <Dialog>
      <DialogTrigger className="inline-flex min-h-9 items-center gap-1 rounded-sm py-1 text-left text-sm wrap-anywhere text-primary underline underline-offset-4 hover:decoration-2 focus-visible:ring-2 focus-visible:ring-ring md:min-h-7">
        <FileSearch className="size-4 shrink-0" aria-hidden />
        {source.file} · {source.location}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="pr-5 wrap-anywhere">{source.file}</DialogTitle>
          <DialogDescription>{source.location}</DialogDescription>
        </DialogHeader>
        <blockquote className="rounded-md border bg-muted/40 p-4 whitespace-pre-wrap wrap-anywhere">
          <span className="block text-sm text-muted-foreground">{source.label}</span>
          <strong>{source.raw}</strong>
        </blockquote>
      </DialogContent>
    </Dialog>
  );
}

function ReviewField({ input, value, choose, goToReview }: {
  input: Input;
  value: string | undefined;
  choose: (value: string) => void;
  goToReview: (() => void) | undefined;
}) {
  const id = useId();
  const options = choicesFor(input);
  const multiple = options.length > 1;
  const label = fieldName(input.field);
  const headings = [...new Set(input.sources.map((source) => source.label))]
    .filter((heading) => heading.toLowerCase().replaceAll('_', ' ') !== label.toLowerCase());
  return (
    <div className="grid items-start gap-2 py-3 text-sm md:grid-cols-[minmax(12rem,32%)_1fr]">
      <div>
        <div className="flex flex-wrap items-center gap-2 font-medium">
          {label}
          {value === undefined && <StatusBadge tone="warning">Conflict</StatusBadge>}
          {value === '' && <StatusBadge tone="neutral">Skipped</StatusBadge>}
          {multiple && value && <StatusBadge tone="success">Selected</StatusBadge>}
        </div>
        {headings.length > 0 && <p className="text-xs wrap-anywhere text-muted-foreground">From {headings.join(', ')}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-1" data-conflict={value === undefined || undefined} role={multiple ? 'radiogroup' : 'group'} aria-label={label}>
        {options.map((option, index) => (
          <div key={option} className={cn(
            'grid items-start gap-x-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]',
            multiple && 'rounded-md border px-3 py-1',
            multiple && value === option && 'border-primary bg-primary/5',
          )}>
            <label className="flex min-h-9 cursor-pointer items-center gap-2 py-1 font-medium tabular-nums wrap-anywhere md:min-h-7">
              <input
                type={multiple ? 'radio' : 'checkbox'}
                name={id}
                checked={value === option}
                aria-label={multiple ? shown(input.field, option) : `Include ${label}`}
                aria-describedby={multiple ? `${id}-sources-${index}` : `${id}-value ${id}-sources-${index}`}
                onChange={(event) => choose(event.target.checked ? option : '')}
                className="size-4 shrink-0 accent-primary"
              />
              <span id={multiple ? undefined : `${id}-value`}>{shown(input.field, option)}</span>
            </label>
            <div id={`${id}-sources-${index}`} className="flex min-w-0 flex-col items-start">
              {input.sources.filter((source) => source.value === option).map((source, i) => <SourceLink key={i} source={source} />)}
            </div>
          </div>
        ))}
        {multiple && (
          <label className="flex min-h-9 cursor-pointer items-center gap-2 px-3 py-1">
            <input type="radio" name={id} checked={value === ''} onChange={() => choose('')} className="size-4 accent-primary" />
            Skip this field
          </label>
        )}
      </div>
      {multiple && goToReview && (
        <button type="button" className="sr-only focus:not-sr-only focus:underline md:col-start-2" onClick={goToReview}>
          Jump to the review button
        </button>
      )}
    </div>
  );
}

function SavedSources({ project }: { project: PrismProject }) {
  const details = useRef<HTMLDetailsElement>(null);
  const disputed = new Set(project.financials.importEvidence?.filter((source) => !source.selected).map((source) => source.field));
  const id = `sources-${project.id}`;
  useEffect(() => {
    if (details.current && window.location.hash === '#' + encodeURIComponent(id)) {
      details.current.open = true;
      details.current.focus();
    }
  }, [id]);

  return (
    <details id={id} ref={details} className="scroll-mt-20 rounded-lg border bg-card p-4 text-sm" tabIndex={-1}>
      <summary className="cursor-pointer font-medium wrap-anywhere">{project.name}</summary>
      <ul className="mt-3 divide-y">
        {project.financials.importEvidence?.map((source, i) => (
          <li className="grid items-center gap-1 py-2 wrap-anywhere sm:grid-cols-3" key={i}>
            <span>{fieldName(source.field)}</span>
            <span className="flex flex-wrap items-center gap-2 tabular-nums">
              {shown(source.field, source.value)}
              {source.selected && disputed.has(source.field) && <StatusBadge tone="success">Selected at import</StatusBadge>}
              {!source.selected && <StatusBadge tone="neutral">Not selected</StatusBadge>}
            </span>
            <SourceLink source={source} />
          </li>
        ))}
      </ul>
      <Button asChild variant="outline" size="sm" className="mt-3">
        <Link href={`/pipeline/${project.id}/financials`}>Current financials</Link>
      </Button>
    </details>
  );
}

function Review({ batch, onStored }: { batch: GateFiles; onStored: () => void }) {
  const [choices, setChoices] = useState(new Map<Input, string>());
  const [request, setRequest] = useState<CsvUpdate | ImportProblems | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const preparing = useRef(false);
  const review = reviewedRows(batch, choices);
  const selected = [...review.evidence.values()].reduce((sum, sources) => sum + new Set(sources.map((item) => item.field)).size, 0);
  const section = useRef<HTMLElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const heading = useId();

  useEffect(() => { section.current?.focus({ preventScroll: true }); }, []);

  function findConflict() {
    const first = section.current?.querySelector<HTMLInputElement>('[data-conflict] input');
    const project = first?.closest('details');
    if (project) project.open = true;
    first?.focus();
    first?.scrollIntoView?.({ block: 'center' });
  }

  async function preview() {
    // Keep the opener focusable for Cancel while guarding even clicks before the busy state renders.
    if (preparing.current) return;
    preparing.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await migrationRequest(review);
      if ('error' in next) setError(next.error);
      else if ('problems' in next) setRequest(next);
      else setRequest({ ...next, file: 'Reviewed files', reviewedGateFiles: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not prepare the project changes.');
    } finally {
      preparing.current = false;
      setBusy(false);
    }
  }

  return (
    <section ref={section} tabIndex={-1} aria-labelledby={heading} className="rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:outline-hidden">
      <SectionHeader id={heading} title="Review inputs" />
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div role="status" className="flex flex-wrap items-center gap-2">
            <span>{batch.projects.length} {batch.projects.length === 1 ? 'project' : 'projects'}</span>
            <span>· {selected} {selected === 1 ? 'input' : 'inputs'} selected</span>
            {review.conflicts > 0 && <StatusBadge tone="warning">{review.conflicts} {review.conflicts === 1 ? 'conflict' : 'conflicts'} to resolve</StatusBadge>}
            {!batch.projects.length && <p>Check the project names and field labels in your files.</p>}
          </div>
          {review.conflicts > 0 && <Button size="sm" variant="outline" onClick={findConflict}>Find conflict</Button>}
        </div>
        {batch.skipped.length > 0 && (
          <details className="rounded-md border p-3 text-sm">
            <summary className="cursor-pointer font-medium">Left out ({batch.skipped.length})</summary>
            <ul className="mt-2 divide-y">
              {batch.skipped.map((source, i) => (
                <li key={i} className="grid items-center gap-1 py-2 wrap-anywhere sm:grid-cols-3">
                  <span>{source.label} · {source.raw}</span>
                  <span>{source.reason}</span>
                  <SourceLink source={source} />
                </li>
              ))}
            </ul>
          </details>
        )}
        {batch.projects.map(({ name, fields }, i) => (
          <details key={name} open={i === 0 || fields.some((input) => choicesFor(input).length > 1)} className="rounded-lg border bg-card px-4">
            <summary className="cursor-pointer py-4 font-semibold wrap-anywhere">{name}</summary>
            <fieldset className="min-w-0 divide-y border-t" disabled={busy}>
              {fields.map((input) => (
                <ReviewField
                  key={input.field}
                  input={input}
                  value={selectedValue(input, choices)}
                  goToReview={!review.conflicts && selected ? () => submit.current?.focus() : undefined}
                  choose={(value) => setChoices(new Map(choices).set(input, value))}
                />
              ))}
            </fieldset>
          </details>
        ))}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button
          ref={submit}
          disabled={!!review.conflicts || !review.evidence.size}
          aria-disabled={busy || undefined}
          onClick={preview}
          className="aria-disabled:pointer-events-none aria-disabled:opacity-50 sm:self-end"
        >
          {busy ? 'Checking changes…' : 'Review changes'}
        </Button>
      </div>
      <ReplaceAllDialog request={request} onClose={() => setRequest(null)} onCsvStored={onStored} />
    </section>
  );
}

function FilePicker() {
  const input = useRef<HTMLInputElement>(null);
  const [batch, setBatch] = useState<GateFiles | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  async function read(files: File[]) {
    if (reading || !files.length) return;
    setError('');
    setReading(true);
    setBatch(null);
    try {
      setBatch(await readGateFiles(files));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read these files.');
    } finally {
      setReading(false);
    }
  }

  return (
    <>
      <Card
        className="flex flex-col gap-4 p-5"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void read(Array.from(event.dataTransfer.files));
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-medium">Drop project files here</p>
            <p className="text-sm text-muted-foreground">CSV, TSV, XLSX, PPTX, DOCX or TXT · 20 files, 10 MB total</p>
          </div>
          <div className="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <input
              type="file" multiple hidden ref={input} aria-label="Project files" accept=".csv,.tsv,.xlsx,.pptx,.docx,.txt"
              onChange={(event) => {
                void read(Array.from(event.target.files ?? []));
                event.target.value = '';
              }}
            />
            <Button disabled={reading} onClick={() => input.current?.click()}>
              <Upload aria-hidden />{reading ? 'Reading files…' : 'Choose files'}
            </Button>
            <Button disabled={reading} variant="outline" onClick={() => read(exampleFiles())}>
              <FolderOpen aria-hidden />Try fictional files
            </Button>
          </div>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">How to label your files</summary>
          <div className="mt-2 flex flex-col gap-2">
            <p>Give each spreadsheet, slide or document table a Project or Name column and a field such as Development cost. Repeat the header if columns change. Match project names across files to combine inputs.</p>
            <p>For portfolio exports, use specific headings such as Project Lead, Pipeline Status, Current Gate and Estimated Development Cost. Check where each heading maps before you save.</p>
            <p>For notes, start each slide or entry with “Project: Harbor Weave”. Repeat the project after a table. Put each labelled value on its own line, such as “Development cost: $160,000” or “Pc: 60%”.</p>
            <p>Use dollar amounts and percentages or decimal probabilities. Calculated results and spreadsheet formulas stay out. Pippin saves the selected fields and their source excerpts, including competing values.</p>
            <a className="underline underline-offset-4" href="/pippin-import-template.csv" download>Download CSV template</a>
          </div>
        </details>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </Card>
      {batch && <Review batch={batch} onStored={() => setBatch((shown) => shown === batch ? null : shown)} />}
    </>
  );
}

export function MigrationWorkbench() {
  const canImport = useStore((s) => allows(s.viewerRole, 'manage:settings'));
  const projects = useStore((s) => s.prismProjects).filter((project) => project.financials.importEvidence?.length);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {canImport ? <FilePicker /> : <p className="text-sm">A director can import project files.</p>}
      {projects.length > 0 && (
        <section className="flex flex-col gap-3">
          <SectionHeader title="Imported sources" className="mb-0" />
          {projects.map((project) => <SavedSources key={project.id} project={project} />)}
        </section>
      )}
    </div>
  );
}
