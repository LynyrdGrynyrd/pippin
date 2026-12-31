'use client';

import { Fragment, lazy, Suspense, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ArrowRight, Compass, Download, Files, Plus, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from '@/composition/store';
import { allows } from '@/platform/auth/permissions';
import { getStorageFailures, subscribeStorageFailures } from '@/composition/data/dal-client';
import { ReplaceAllDialog } from '@/composition/data/ui/ReplaceAllDialog';
import { importRequest, startFreshRequest, type ImportProblems, type ReplaceAllRequest } from '@/composition/data/ui/replace-all-requests';
import { ExploreDemoData } from '@/composition/data/ui/ExploreDemoData';
import { startTour, tourProjectId } from '@/modules/onboarding/ui/GuidedTour';
import { focusPageHeading } from '@/shared/lib/focus';
import { shownDemoSet } from '@/composition/demo/demo-set-index';
import { Button } from '@/shared/ui/button';
import { isAuthEnabled } from '@/platform/runtime/auth-flag';

// Its form library loads with the first click, not with every dashboard.
const AddPrismProjectModal = lazy(() =>
  import('@/modules/projects/ui/AddPrismProjectModal').then((mod) => ({ default: mod.AddPrismProjectModal })),
);

/** The strip's actions: one row of small buttons. */
const ACTION = 'h-auto min-h-9 max-w-full gap-1 px-2 py-1 text-xs whitespace-normal md:min-h-7 [&_svg]:size-3';
const EMPTY_ACTION = 'h-auto min-h-10 max-w-full px-3 py-2 whitespace-normal';

/**
 * The dashboard's first-visit strip. Over sample data it names the set and offers the
 * portfolio review, tour, case study and data actions; over an empty portfolio, sample data, an import or a
 * first project, even once dismissed. Over the visitor's own data, or sample data once dismissed, it shows nothing.
 */
export function DemoDataBanner() {
  const portfolioId = useStore((s) => s.prismPortfolio?.id);
  const projects = useStore((s) => s.prismProjects);
  const projectCount = projects.length;
  const demo = shownDemoSet(portfolioId, projects);
  const storageFailures = useSyncExternalStore(subscribeStorageFailures, getStorageFailures, getStorageFailures);
  const welcomeDismissed = useStore((s) => s.welcomeDismissed);
  const dismissWelcome = useStore((s) => s.dismissWelcome);
  // Replacing the data is a director's; adding a project takes edit:projects.
  const canReplace = useStore((s) => allows(s.viewerRole, 'manage:settings'));
  const canAdd = useStore((s) => allows(s.viewerRole, 'edit:projects'));
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [request, setRequest] = useState<ReplaceAllRequest | ImportProblems | null>(null);
  const [addOpen, setAddOpen] = useState<boolean>();

  // An empty portfolio keeps its way to sample data and a first project, dismissed or not.
  if (projectCount > 0 && (welcomeDismissed || !demo)) {
    return null;
  }
  // Projects that could not be read are not "no projects": the storage banner speaks for them.
  if (projectCount === 0 && storageFailures.length > 0) return null;

  function handleDismiss(): void {
    dismissWelcome();
    focusPageHeading();
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files?.[0];
    if (!file) return;
    void importRequest(file, file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json').then((next) => {
      if ('error' in next) toast.error(next.error);
      else setRequest(next);
    });

    // Reset so the same file can be re-selected if needed
    e.target.value = '';
  }

  const importActions = (
    // Keyed, so Start Fresh's button does not become this one, focus and all, when the strip changes.
    <Fragment key="import">
      <Button variant="outline" size="sm" className={demo ? ACTION : EMPTY_ACTION} onClick={() => fileInputRef.current?.click()}>
        <Upload aria-hidden="true" />
        Import
      </Button>
      <a
        href="/pippin-import-template.csv"
        download="pippin-import-template.csv"
        className="inline-flex h-9 items-center gap-1 px-2 text-xs text-muted-foreground transition-colors hover:text-foreground md:h-7"
      >
        <Download className="size-3" aria-hidden="true" />
        Template <span className="sr-only">for CSV import</span>
      </a>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.csv"
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        onChange={handleImportFile}
      />
    </Fragment>
  );

  // A sample project's id tells us where it came from, even after someone edits it.
  const sampleCount = demo ? projects.filter(({ id }) => demo.projectIds.includes(id)).length : 0;
  const mixed = demo && sampleCount < projectCount;
  const label = mixed
    ? `${sampleCount} of ${projectCount} projects came from the ${demo.label} sample.`
    : demo ? `Sample data: ${demo.label}.` : 'No projects yet.';
  let notice = 'Your data stays in this browser. Export JSON to keep a copy.';
  if (isAuthEnabled()) {
    notice = mixed && canReplace
      ? 'Your team shares this data on the server. Start Fresh removes all projects and edits.'
      : 'Your team shares this data on the server. Export JSON to keep a copy.';
  } else if (mixed && canReplace) {
    notice = 'Start Fresh removes all projects and edits from this browser.';
  } else if (demo && !mixed) {
    notice = 'Changes stay in this browser.';
  }

  const addProject = (
    <Button size="sm" className={EMPTY_ACTION} onClick={() => setAddOpen(true)}>
      <Plus aria-hidden="true" />
      Add Project
    </Button>
  );
  const caseStudy = (
    <Button variant={demo ? 'outline' : 'ghost'} size="sm" className={demo ? ACTION : EMPTY_ACTION} asChild>
      <Link href="/case-study">Case Study</Link>
    </Button>
  );

  return (
    <div role="status" className={demo
      ? 'relative flex items-start gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm print:hidden'
      : 'rounded-lg border bg-card p-4 shadow-sm sm:p-5 print:hidden'}>
      <div className={demo ? 'flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2' : 'flex flex-col gap-4'}>
        <p className={demo ? 'pr-9 md:pr-0' : undefined}>
          <span className={demo ? 'font-medium' : 'block text-lg font-semibold'}>{label}</span>{' '}
          <span className={demo ? 'text-xs text-muted-foreground' : 'text-sm text-muted-foreground'}>
            {notice}
          </span>
        </p>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {demo ? (
            <>
              <Button variant="outline" size="sm" className={ACTION} asChild>
                <Link href="/portfolio/review" prefetch={false}>Review portfolio <ArrowRight aria-hidden="true" /></Link>
              </Button>
              {tourProjectId(projects) && (
                <Button variant="outline" size="sm" className={ACTION} onClick={startTour}>
                  <Compass className="text-warning" aria-hidden="true" />
                  Take a Tour
                </Button>
              )}
              {caseStudy}
              {canReplace && (
                <>
                  {importActions}
                  <Button variant="ghost" size="sm" className={ACTION} onClick={() => setRequest(startFreshRequest())}>
                    <Trash2 aria-hidden="true" />
                    Start Fresh
                  </Button>
                </>
              )}
            </>
          ) : (
            <>
              {canAdd &&
                (addOpen === undefined ? (
                  addProject
                ) : (
                  <Suspense fallback={addProject}>
                    <AddPrismProjectModal open={addOpen} onOpenChange={setAddOpen} trigger={addProject} />
                  </Suspense>
                ))}
              {canReplace && (
                <>
                  <Button variant="outline" size="sm" className={EMPTY_ACTION} asChild>
                    <Link href="/migration" prefetch={false}><Files aria-hidden="true" />Review gate files</Link>
                  </Button>
                  {importActions}
                  <ExploreDemoData />
                </>
              )}
              {caseStudy}
            </>
          )}
        </div>
      </div>
      {demo && !welcomeDismissed && (
        <Button
          variant="ghost"
          size="icon"
          // The 44px hit area the dialog Close button has.
          className="absolute top-2 right-3 h-7 w-7 shrink-0 after:absolute after:-inset-2 after:content-[''] md:relative md:top-auto md:right-auto"
          aria-label="Dismiss"
          onClick={handleDismiss}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}
      <ReplaceAllDialog request={request} onClose={() => setRequest(null)} />
    </div>
  );
}
