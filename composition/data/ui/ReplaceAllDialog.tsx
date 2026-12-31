'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useShallow } from 'zustand/shallow';
import { useStore } from '@/composition/store';
import { recordsShown, recordVersions } from '@/composition/store/records-shown';
import { reloadSharedData } from '@/composition/store/reload-shared-data';
import { DalHttpError, StorageFullError, StorageRollbackError } from '@/composition/store/dal-provider';
import { replaceProblem } from '@/composition/data/data-problem';
import { placeOf } from '@/composition/data/import-export';
import { getPreviousDataInfo, hasRoomForCopy, previousDataReplaced, readPreviousData, type PreviousUpdate } from '@/composition/data/previous-data';
import { replaceAll } from '@/composition/data/replace-all';
import { saveProjects } from '@/composition/data/save-projects';
import { savesSettled } from '@/composition/store/shared-records';
import { flushQueuedPrismProjectWrites } from '@/modules/projects/state';
import { allows } from '@/platform/auth/permissions';
import { isAuthEnabled } from '@/platform/runtime/auth-flag';
import * as z from '@/shared/lib/zod';
import { STATUS_TONE } from '@/shared/components/status-tone';
import { useOpenerFocus } from '@/shared/hooks/use-opener-focus';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { BackupProjects } from './BackupProjects';
import { CsvUpdateContent, countsText } from './CsvUpdateContent';
import { ConfirmFooter, Notes, ScrollRegion, type FocusHandlers } from './replace-all-parts';
import { undoRequest, type CsvUpdate, type ImportProblems, type ReplaceAllRequest } from './replace-all-requests';

const { Icon: Danger } = STATUS_TONE.danger;

const ENTITIES = [
  { key: 'projects', label: 'Projects', one: 'project', many: 'projects' },
  { key: 'ideas', label: 'Ideas', one: 'idea', many: 'ideas' },
  { key: 'gateReviews', label: 'Gate reviews', one: 'gate review', many: 'gate reviews' },
  { key: 'postLaunchReviews', label: 'Post-launch reviews', one: 'post-launch review', many: 'post-launch reviews' },
  { key: 'scenarios', label: 'Scenarios', one: 'scenario', many: 'scenarios' },
  { key: 'objectives', label: 'Objectives', one: 'objective', many: 'objectives' },
  { key: 'scorecards', label: 'VBS and SPARK scorecards', one: 'VBS or SPARK scorecard', many: 'VBS and SPARK scorecards' },
] as const;

/** The work a project carries with it: a file of project rows brings none of it back. */
type SnapshotProject = ReplaceAllRequest['snapshot']['projects'][number];
const WITHIN_PROJECTS: readonly { label: string; count: (project: SnapshotProject) => number }[] = [
  {
    label: 'PRISM scorecards',
    count: ({ prismEvaluations }) => prismEvaluations.flatMap((e) => e.raterScores).filter((card) => card.criterionScores.some((c) => c.subFactorScores.length > 0)).length,
  },
  { label: 'Risks', count: ({ risks = [] }) => risks.length },
  { label: 'Assumptions', count: ({ assumptions = [] }) => assumptions.length },
  { label: 'Customer trials', count: ({ customerQualifications = [] }) => customerQualifications.flatMap((q) => q.trials).length },
];

const inAll = (projects: readonly SnapshotProject[], count: (project: SnapshotProject) => number) => projects.reduce((sum, project) => sum + count(project), 0);

type Counts = Record<(typeof ENTITIES)[number]['key'], number>;

/** How long the toast that offers Undo stays; Settings, Data Management offers it until the next replace or CSV update. */
const UNDO_TOAST_MS = 10_000;

/** The version of everything the store holds: a record added, changed or deleted gives another text. */
function versionsShown(): string {
  return recordVersions(recordsShown(useStore.getState()));
}

/** Puts back what the last replace took away, unless someone has changed the data `since`: Undo would take that away unseen. */
async function undoLastReplace(since: string): Promise<void> {
  const previous = readPreviousData();
  if (!previous || 'writes' in previous) {
    toast.error('There is no copy to put back.');
    return;
  }
  await reloadSharedData();
  if (versionsShown() === since) await applyReplaceAll(undoRequest(previous));
  else toast.error('Nothing was undone: the data has changed since. Settings, Data Management can still put the earlier data back, and lists what goes.');
}

/**
 * Replaces all shared data, reloads the store from the DAL and toasts the counts, with Undo. The
 * dialog calls it on confirm; Load Sample Data calls it directly when there is nothing to lose.
 * `keepCopy` is false when the user went ahead without room for one. Resolves false after a
 * failure, which it has already reported.
 */
export function applyReplaceAll(request: ReplaceAllRequest, keepCopy = true, expectedVersions = versionsShown()): Promise<boolean> {
  const counts = ENTITIES.map(({ key, one, many }) => ({ n: addedCount(request, key), one, many }))
    .filter(({ n }) => n > 0)
    .map(({ n, one, many }) => `${n} ${n === 1 ? one : many}`);
  return storeAndSay({
    write: () => replaceAll(request.snapshot, {
      ...request.options,
      expectedVersions,
      ...(keepCopy ? { replacedBy: request.source } : {}),
      onBrowserDataError: () => {
        const action = request.options?.forgetBrowserData ? 'clear' : 'restore';
        toast.warning(`The team’s portfolio changed. This browser could not ${action} all gate drafts, reviewer details and analytics.`);
      },
    }),
    done: counts.length > 0 ? `${request.done}: ${counts.join(', ')}` : request.done,
    failed: request.failed,
    refusal: (error) => request.listProjects && error instanceof DalHttpError && error.status === 409
      ? 'Nothing was replaced. The portfolio changed. Choose the file again to review the latest data.'
      : refusalOf(error, request.snapshot),
    undo: (versions) => void undoLastReplace(versions),
  });
}

/** Stores what a CSV update's list showed, all or none; nothing once one of its projects has changed since. */
function applyCsvUpdate({ file, added, changes }: CsvUpdate, keepCopy: boolean): Promise<boolean> {
  const writes = [
    ...changes.map(({ before, after }) => ({ id: before.id, base: before.updatedAt, project: after })),
    ...added.map((project) => ({ id: project.id, base: null, project })),
  ];
  return applyProjectUpdate({
    writes,
    source: file,
    keepCopy,
    done: `${file}: ${countsText([[changes.length, 'updated'], [added.length, 'added']])}`,
    failed: `${file} was not imported.`,
    stale: 'One of its projects has changed since the list was made. Choose the file again.',
  });
}

/** The same atomic write, conflict check and Undo for a reviewed file or a selection in the pipeline. */
export function applyProjectUpdate({ writes, source, keepCopy, done, failed, stale }: {
  writes: PreviousUpdate['writes'];
  source: string;
  keepCopy: boolean;
  done: string;
  failed: string;
  stale: string;
}): Promise<boolean> {
  const member = useStore.getState().viewer?.id;
  let previous: PreviousUpdate | null = null;
  return storeAndSay({
    write: async () => {
      const { viewerRole, viewer } = useStore.getState();
      if (viewer?.id !== member || !allows(viewerRole, 'edit:projects')) throw new DalHttpError('Project editing unavailable', 403);
      previous = await saveProjects(writes, keepCopy ? { replacedBy: source } : 'leave');
      return previous !== null;
    },
    done,
    failed,
    refusal: (error) => isChanged(error) ? stale : refusalOf(error),
    undo: () => previous && void undoUpdate(previous),
  });
}

/** Puts back what a CSV update changed, all or none: nothing once one of its projects has changed since. */
async function undoUpdate({ writes, replacedBy, replacedAt }: PreviousUpdate): Promise<void> {
  await storeAndSay({
    write: async () => {
      // The kept copy is a later update's when two were made in a row: that one stays.
      await saveProjects(writes, getPreviousDataInfo()?.replacedAt === replacedAt ? 'drop' : 'leave');
      return false;
    },
    done: `The projects are as before ${replacedBy}`,
    failed: 'Nothing was undone.',
    refusal: (error) => (isChanged(error) ? changedSince(writes) : refusalOf(error)),
  });
}

/** Names the projects that are no longer the copy a write was made from, as the store has them. */
function changedSince(writes: PreviousUpdate['writes']): string {
  const shown = new Map(useStore.getState().prismProjects.map((project) => [project.id, project]));
  const changed = writes.filter(({ id, base }) => (shown.get(id)?.updatedAt ?? null) !== base);
  const names = changed.map(({ id, project }) => `“${shown.get(id)?.name ?? project?.name ?? 'A deleted project'}”`);
  // None differs when a project it would remove has gained a review, a scorecard or a scenario.
  if (names.length === 0) return 'One of the projects has records of its own now.';
  return `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''} ${names.length === 1 ? 'has' : 'have'} changed since.`;
}

/** The DAL refused a write for what someone else stored, or deleted, since it was made. */
const isChanged = (error: unknown) => error instanceof DalHttpError && [404, 409].includes(error.status);

/** One write of shared data, and what to say of it. */
interface SharedWrite {
  /** Resolves to whether a copy was kept for Undo. */
  write: () => Promise<boolean>;
  /** The success toast. */
  done: string;
  /** The error toast: this, then why. */
  failed: string;
  refusal: (error: unknown) => string;
  /** The success toast's Undo; it gets the versions the store held when the toast was shown. */
  undo?: (versions: string) => void;
}

/** Runs one write of shared data, reloads the store from the DAL and says what happened. Resolves to whether it was stored. */
async function storeAndSay({ write, done, failed, refusal, undo }: SharedWrite): Promise<boolean> {
  const problem = replaceProblem();
  if (problem) {
    toast.error(`${failed} ${problem}`);
    return false;
  }
  let kept: boolean;
  try {
    // An edit still waiting to be saved belongs to the data it was made in, and to its copy.
    await flushQueuedPrismProjectWrites();
    await savesSettled();
    kept = await write();
  } catch (error) {
    if (!isChanged(error)) console.error(failed, error);
    // A blocked rollback can leave a new recovery copy in localStorage. Refresh the card too.
    if (error instanceof StorageRollbackError) previousDataReplaced(undefined);
    // The write read what is stored first: what the page saves next must be made from the same copy, and the
    // reason names what is stored now.
    await reloadSharedData();
    toast.error(`${failed} ${refusal(error)}`);
    return false;
  }
  await reloadSharedData();
  if (kept && undo) {
    const versions = versionsShown();
    toast.success(done, { duration: UNDO_TOAST_MS, action: { label: 'Undo', onClick: () => undo(versions) } });
  } else {
    toast.success(done);
  }
  return true;
}

/** Why a replace changed nothing, naming the record when one record is why. */
function refusalOf(error: unknown, snapshot?: ReplaceAllRequest['snapshot']): string {
  if (error instanceof StorageRollbackError) return 'This browser could not put everything back. Check the portfolio and Previous Data before trying again.';
  if (error instanceof StorageFullError) return "This browser's storage has no room for it.";
  if (snapshot && error instanceof z.ZodError) {
    const [issue] = error.issues;
    const place = placeOf(snapshot, issue?.path ?? []);
    return `${place.charAt(0).toUpperCase()}${place.slice(1)} ${issue?.code === 'custom' ? issue.message : 'is not valid'}.`;
  }
  if (!(error instanceof DalHttpError)) return isAuthEnabled() ? 'The server could not be reached.' : 'The data could not be stored.';
  if (error.status === 409) return 'Someone changed the data meanwhile. Try again.';
  return error.status === 401 ? 'You were signed out. Sign in again first.' : `The server refused it (error ${error.status}).`;
}

/** How many records of a kind the replace writes; a snapshot may leave objectives and scorecards to their default, none. */
function addedCount(request: ReplaceAllRequest, key: keyof Counts): number {
  return (request.snapshot[key] ?? []).length;
}

/**
 * Asks before any replacement of all shared data, or lists what stops an import. Cancel has the focus. The dialog has no trigger,
 * so it hands focus back to the control that opened it, or to the page heading once a replace has
 * removed that control.
 */
export function ReplaceAllDialog({ request, onClose, onCsvSaving, onCsvStored, onCsvFailed }: {
  request: ReplaceAllRequest | ImportProblems | CsvUpdate | PreviousUpdate | null;
  onClose: () => void;
  onCsvSaving?: () => void;
  onCsvStored?: () => void;
  onCsvFailed?: () => void;
}) {
  const { restoreFocus, focusHandlers: focus } = useOpenerFocus({ fallbackToHeading: true });

  /** Once the replace or the update is stored: its opener may have gone with the data. */
  const refocus = () => {
    if (document.activeElement === document.body) restoreFocus();
  };

  return (
    <AlertDialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      {request && 'problems' in request && <ImportProblemsContent {...request} {...focus} />}
      {request && 'snapshot' in request && (
        <ReplaceAllDialogContent
          request={request}
          {...focus}
          onConfirm={(keepCopy, versions) => void applyReplaceAll(request, keepCopy, versions).then(refocus)}
        />
      )}
      {request && 'changes' in request && (
        <CsvUpdateContent update={request} {...focus} onConfirm={(keepCopy) => {
          onCsvSaving?.();
          void applyCsvUpdate(request, keepCopy).then((saved) => {
            if (saved) onCsvStored?.();
            else onCsvFailed?.();
            refocus();
          });
        }} />
      )}
      {request && 'writes' in request && <PutBackContent update={request} {...focus} onConfirm={() => void undoUpdate(request).then(refocus)} />}
    </AlertDialog>
  );
}

/** Asks before a CSV update is taken back. */
function PutBackContent({ update: { replacedBy, writes }, onConfirm, ...focus }: { update: PreviousUpdate; onConfirm: () => void } & FocusHandlers) {
  const toPutBack = writes.filter(({ project }) => project !== null).length;
  return (
    <AlertDialogContent {...focus}>
      <AlertDialogHeader>
        <AlertDialogTitle className="wrap-anywhere">{`Put back the projects from before ${replacedBy}?`}</AlertDialogTitle>
        <AlertDialogDescription>{countsText([[toPutBack, 'to put back'], [writes.length - toPutBack, 'to remove']])}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction onClick={onConfirm}>Put it back</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}

/** Every cell to fix, by the row a spreadsheet shows. */
function ImportProblemsContent({ title, problems, ...focus }: ImportProblems & FocusHandlers) {
  return (
    <AlertDialogContent className="max-w-2xl" {...focus}>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>
          {problems.length === 1 ? 'Fix 1 cell and import the file again.' : `Fix ${problems.length} cells and import the file again.`}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <ScrollRegion label="Cells to fix" className="max-h-[55dvh]">
        <table className="w-full table-fixed text-xs tabular-nums sm:text-sm">
          <thead>
            <tr className="text-left align-top">
              {[['Row', 'w-10'], ['Project', 'w-1/4'], ['Column', 'w-1/4'], ['Problem', '']].map(([heading, width]) => (
                <th key={heading} scope="col" className={cn('pb-1 pr-3 font-medium last:pr-0', width)}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {problems.map(({ row, project, column, problem }, i) => (
              <tr key={i} className="align-top">
                <td className="py-0.5 pr-3">{row}</td>
                <td className="py-0.5 pr-3 wrap-anywhere">{project}</td>
                <td className="py-0.5 pr-3 wrap-anywhere">{column}</td>
                <td className="py-0.5 wrap-anywhere">{problem}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <AlertDialogFooter>
        <AlertDialogCancel>Close</AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}

/** Always show projects and every count that changes, even in the compact phone view. */
function RecordTotals({ request, projects, current }: { request: ReplaceAllRequest; projects: readonly SnapshotProject[]; current: Counts }) {
  const [expanded, setExpanded] = useState(false);
  const backup = !!request.exportedAt;
  const totals = [
    ...ENTITIES.map(({ key, label }) => ({ label, removed: current[key], brought: addedCount(request, key) })),
    ...WITHIN_PROJECTS.map(({ label, count }) => ({ label, removed: inAll(projects, count), brought: inAll(request.snapshot.projects, count) })),
  ];
  return (
    <div>
      <AlertDialogDescription asChild>
        <table className="w-full text-left wrap-anywhere tabular-nums">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Record</span></th>
              <th scope="col" className="pl-2 text-right font-medium">{backup ? 'Now' : 'Removed'}</th>
              <th scope="col" className="pl-2 text-right font-medium">{backup ? 'After' : 'Added'}</th>
            </tr>
          </thead>
          <tbody>
            {totals.map(({ label, removed, brought }, index) => (
              <tr key={label} className={cn(
                backup && 'border-t',
                backup && removed !== brought && 'text-foreground',
                backup && !expanded && index > 0 && removed === brought && 'hidden md:table-row',
              )}>
                <th scope="row" className="font-normal">{label}</th>
                <td className="text-right">{removed}</td>
                <td className="text-right">{brought}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </AlertDialogDescription>
      {backup && totals.slice(1).some(({ removed, brought }) => removed === brought) && (
        <Button variant="link" className="px-0 md:hidden" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show fewer totals' : 'Show all totals'}
        </Button>
      )}
    </div>
  );
}

/** Reads the store only while the dialog is open. */
function ReplaceAllDialogContent({
  request,
  onConfirm,
  ...focus
}: FocusHandlers & {
  request: ReplaceAllRequest;
  onConfirm: (keepCopy: boolean, versions: string) => void;
}) {
  // Reviews and scenarios load only on the pages that show them, and a team changes the rest meanwhile.
  const [reviewed, setReviewed] = useState<string>();
  useEffect(() => {
    let active = true;
    void reloadSharedData().then(() => {
      // A tab can reload the store while this stays open. Never advance the confirmation along with it.
      if (active) setReviewed(versionsShown());
    });
    return () => { active = false; };
  }, []);
  // What `replaceProblem` reads of it: a kind that did not load shows as the reason.
  useStore((s) => s.loadFailures);
  // Measured once: the answer holds while the dialog is open, and measuring writes to storage.
  const [hasRoom] = useState(() => hasRoomForCopy(request.snapshot, request.options));
  const problem = replaceProblem() ?? (reviewed && request.stillCurrent?.() === false
    ? 'Portfolio settings or objectives changed. Close this dialog and try again to use the latest values.'
    : null);
  const projects = useStore((s) => s.prismProjects);
  const current = useStore(useShallow((s): Counts => Object.fromEntries(Object.entries(recordsShown(s)).map(([key, records]) => [key, records.length])) as Counts));

  if (problem) {
    return (
      <AlertDialogContent {...focus}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{request.title}</AlertDialogTitle>
          <AlertDialogDescription className="flex items-start gap-2 text-left text-destructive">
            <Danger className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {problem}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Close</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    );
  }

  return (
    <AlertDialogContent className={cn('grid-cols-1', request.exportedAt && 'max-w-3xl')} {...focus}>
      <AlertDialogHeader>
        <AlertDialogTitle className="wrap-anywhere">{request.title}</AlertDialogTitle>
      </AlertDialogHeader>
      <div className={cn('grid grid-cols-1 items-start gap-4', request.exportedAt && 'md:grid-cols-2 md:gap-6')}>
        {request.exportedAt && <BackupProjects current={projects} backup={request.snapshot} exportedAt={request.exportedAt} />}
        <RecordTotals request={request} projects={projects} current={current} />
      </div>
      <Notes notes={request.notes} />
      {request.listProjects && !request.exportedAt && request.snapshot.projects.length > 0 && (
        <ScrollRegion label="Projects in the file">
          <ul className="grid gap-0.5">
            {request.snapshot.projects.map((project) => (
              <li key={project.id} className="wrap-anywhere">{project.name}</li>
            ))}
          </ul>
        </ScrollRegion>
      )}
      <ConfirmFooter
        hasRoom={hasRoom}
        offerExport={!!request.exportedAt}
        confirm={
          <AlertDialogAction
            variant={request.destructive ? 'destructive' : 'default'}
            className="h-auto min-h-10 whitespace-normal"
            disabled={!reviewed}
            onClick={() => reviewed && onConfirm(hasRoom, reviewed)}
          >
            {request.confirmLabel}
          </AlertDialogAction>
        }
      />
    </AlertDialogContent>
  );
}
