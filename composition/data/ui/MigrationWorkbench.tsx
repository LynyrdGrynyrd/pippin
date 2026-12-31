'use client';

import Link from 'next/link';
import { FolderOpen, Upload } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useStore } from '@/composition/store';
import type { PrismProject } from '@/modules/projects/model';
import { allows } from '@/platform/auth/permissions';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { csvNameKey } from '../csv-import';
import { dataProblem } from '../data-problem';
import { readGateFiles, type GateFiles, type Input } from '../migration/gate-files';
import { receiptFor, reconcile, type Receipt, type Reconciliation, type ReviewIssue } from '../migration/reconciliation';
import { migrationRequest, missingPayoffMessage, reviewedRows } from '../migration/review';
import { Input as SearchInput } from '@/shared/ui/input';
import { matchesSource, MigrationInputs, SourceLink } from './MigrationInputs';
import { MigrationReport, MigrationReceipt } from './MigrationReport';
import { fieldName, shown } from './migration-format';
import { ReplaceAllDialog } from './ReplaceAllDialog';
import type { CsvUpdate, ImportProblems } from './replace-all-requests';
import { useUnreadData } from './use-unread-data';

function exampleFiles() {
  return [
    new File([
      'Project Name,Current Stage,Estimated Development Cost (USD),Testing cost,Launch cost,Payoff PV,Pd,Pv,Pc\n' +
      'Harbor Weave,development,160000,90000,120000,1800000,85%,75%,60%',
    ], 'Estimates.csv'),
    new File(['Project: Harbor Weave\nDevelopment cost: $180,000\nLaunch cost: $120,000'], 'Minutes.txt'),
  ];
}

function SavedSources({ project }: { project: PrismProject }) {
  const details = useRef<HTMLDetailsElement>(null);
  const [expanded, setExpanded] = useState(false);
  const id = `sources-${project.id}`;
  useEffect(() => {
    if (details.current && window.location.hash === '#' + encodeURIComponent(id)) {
      details.current.open = true;
      details.current.focus();
    }
  }, [id]);

  return (
    <details id={id} ref={details} onToggle={(event) => setExpanded(event.currentTarget.open)} className="scroll-mt-20 rounded-lg border bg-card p-4 text-sm" tabIndex={-1}>
      <summary className="cursor-pointer font-medium wrap-anywhere">{project.name}</summary>
      {expanded && <Excerpts project={project} />}
    </details>
  );
}

// Avoid mounting a dialog and its trigger for every row of a large import.
function Excerpts({ project }: { project: PrismProject }) {
  const disputed = new Set(project.financials.importEvidence?.filter((source) => !source.selected).map((source) => source.field));
  return (
    <>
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
      <Button asChild variant="outline" size="sm" className="mt-3 h-auto min-h-9 whitespace-normal">
        <Link href={`/pipeline/${project.id}/financials`}>Current financials</Link>
      </Button>
    </>
  );
}

function Review({ batch, onStored, saving, setSaving, problem }: {
  batch: GateFiles;
  onStored: (receipt: Receipt) => void;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  problem: string | null;
}) {
  const [choices, setChoices] = useState(new Map<Input, string>());
  const [request, setRequest] = useState<(CsvUpdate & { review: Reconciliation }) | ImportProblems | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const preparing = useRef(false);
  const [incomplete, setIncomplete] = useState<{ name: string; gaps: string }[]>([]);
  const [issues, setIssues] = useState<ReviewIssue[]>([]);
  const stored = useStore((s) => s.prismProjects);
  const review = useMemo(() => reconcile(batch, choices, problem ? null : stored, issues), [batch, choices, problem, stored, issues]);
  const section = useRef<HTMLElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const heading = useId();

  useEffect(() => { section.current?.focus({ preventScroll: true }); }, []);

  async function preview() {
    // Keep the opener focusable for Cancel while guarding even clicks before the busy state renders.
    if (preparing.current || saving || problem) return;
    preparing.current = true;
    setBusy(true);
    setError('');
    setIncomplete([]);
    setIssues([]);
    try {
      const next = await migrationRequest(reviewedRows(batch, choices));
      if ('error' in next) {
        setError(next.error);
        if ('incomplete' in next) {
          setIncomplete(next.incomplete);
          setIssues(next.incomplete.map(({ name, gaps }) => ({ name, reason: `Confirm ${gaps}` })));
        }
      } else if ('problems' in next) {
        setIssues(next.problems.map(({ project, column, problem }) => ({ name: project, reason: `${fieldName(column)} · ${problem}` })));
        setRequest(next);
      } else {
        // CSV validation refreshed the store. Freeze exactly that comparison before the dialog opens.
        const review = reconcile(batch, choices, useStore.getState().prismProjects, []);
        setRequest({ ...next, file: 'Reviewed files', reviewedGateFiles: true, review });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not prepare the project changes.');
    } finally {
      preparing.current = false;
      setBusy(false);
    }
  }

  return (
    <section ref={section} tabIndex={-1} data-editing aria-labelledby={heading} className="rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:outline-hidden">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <SectionHeader id={heading} title="Review inputs" className="mb-0 flex-1" />
        <MigrationReport review={review} disabled={!!problem || busy || saving} />
      </div>
      <div className="flex flex-col gap-3">
        <MigrationInputs
          review={review}
          busy={busy || saving}
          error={problem ?? error}
          incomplete={incomplete}
          goToReview={() => submit.current?.focus()}
          choose={(input, value) => {
            setChoices(new Map(choices).set(input, value));
            const key = review.projects.find((project) => project.fields.includes(input))?.key;
            const other = incomplete.filter(({ name }) => csvNameKey(name) !== key);
            setError(missingPayoffMessage(other));
            setIncomplete(other);
            setIssues(issues.filter(({ name }) => csvNameKey(name) !== key));
          }}
        />
        <Button
          ref={submit}
          disabled={!!problem || saving || !!review.conflicts || !review.selected}
          aria-disabled={busy || undefined}
          onClick={preview}
          className="h-auto min-h-10 whitespace-normal aria-disabled:pointer-events-none aria-disabled:opacity-50 sm:self-end"
        >
          {saving ? 'Saving changes…' : busy ? 'Checking changes…' : 'Review changes'}
        </Button>
      </div>
      <ReplaceAllDialog
        request={request}
        onClose={() => setRequest(null)}
        onCsvSaving={() => setSaving(true)}
        onCsvFailed={() => {
          setSaving(false);
          setError('Save could not be confirmed. Check the portfolio and review changes again. Your choices are still here.');
        }}
        onCsvStored={() => {
          setSaving(false);
          if (request && 'review' in request) onStored(receiptFor(request.review, request, new Date().toISOString()));
        }}
      />
    </section>
  );
}

function FilePicker({ problem }: { problem: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [batch, setBatch] = useState<GateFiles | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  async function read(files: File[]) {
    if (reading || saving || !files.length) return;
    setError('');
    setReading(true);
    setBatch(null);
    try {
      setBatch(await readGateFiles(files));
      setReceipt(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read these files.');
    } finally {
      setReading(false);
    }
  }

  return (
    <>
      <Card
        className="flex flex-col gap-4 p-4 wrap-anywhere sm:p-5"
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
          <div className="grid w-full min-w-0 grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <input
              type="file" multiple hidden disabled={reading || saving} ref={input} aria-label="Project files" accept=".csv,.tsv,.xlsx,.pptx,.docx,.txt"
              onChange={(event) => {
                void read(Array.from(event.target.files ?? []));
                event.target.value = '';
              }}
            />
            <Button className="h-auto min-h-10 whitespace-normal" disabled={reading || saving} onClick={() => input.current?.click()}>
              <Upload aria-hidden />{reading ? 'Reading files…' : 'Choose files'}
            </Button>
            <Button className="h-auto min-h-10 whitespace-normal" disabled={reading || saving} variant="outline" onClick={() => read(exampleFiles())}>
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
      {batch && <Review batch={batch} saving={saving} setSaving={setSaving} problem={problem} onStored={(receipt) => {
        setReceipt(receipt);
        setBatch(null);
      }} />}
      {receipt && <MigrationReceipt receipt={receipt} problem={problem} />}
    </>
  );
}

export function MigrationWorkbench() {
  const canImport = useStore((s) => allows(s.viewerRole, 'manage:settings'));
  const viewer = useStore((s) => s.viewer?.id);
  useStore((s) => s.loadFailures);
  useUnreadData();
  const problem = dataProblem();
  const projects = useStore((s) => s.prismProjects).filter((project) => project.financials.importEvidence?.length);
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const visible = projects.filter((project) => !term || project.name.toLowerCase().includes(term)
    || project.financials.importEvidence?.some((source) => fieldName(source.field).toLowerCase().includes(term) || matchesSource(source, term)));
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {canImport ? <FilePicker key={viewer} problem={problem} /> : <p className="text-sm">A director can import project files.</p>}
      {!problem && projects.length > 0 && (
        <section className="flex flex-col gap-3">
          <SectionHeader title="Imported sources" className="mb-0" />
          <SearchInput type="search" className="min-w-0 max-w-sm" aria-label="Search imported sources"
            placeholder="Project, field or source" value={query} onChange={(event) => setQuery(event.target.value)} />
          {term && <p role="status" className="text-sm">{visible.length} of {projects.length} projects</p>}
          {visible.map((project) => <SavedSources key={project.id} project={project} />)}
        </section>
      )}
    </div>
  );
}
