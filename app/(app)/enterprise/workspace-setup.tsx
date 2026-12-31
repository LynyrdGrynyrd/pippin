'use client';

import { lazy, Suspense, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Download, ShieldCheck, Users } from 'lucide-react';
import { useStore } from '@/composition/store';
import { useUnreadData } from '@/composition/data/ui/use-unread-data';
import { DEMO_SET_INDEX } from '@/composition/demo/demo-set-index';
import { reviewSheetPath } from '@/modules/gates/ui/gate-review-meta';
import { mondayOf, staffingSchedule } from '@/modules/portfolio/model/capacity';
import { capturePortfolio } from '@/modules/portfolio/model/portfolio-snapshot';
import { PortfolioBaseline } from '@/modules/portfolio/ui/PortfolioBaseline';
import { ecvGate, isActiveProject, isProductProject, noEcvReason } from '@/modules/projects/model';
import { editHref } from '@/modules/projects/ui/edit-link';
import { allows, type UserRole } from '@/platform/auth/permissions';
import { PreviewNotice } from '@/platform/auth/ui/PreviewNotice';
import { roleLabel } from '@/platform/auth/ui/role-labels';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { TermText } from '@/shared/components/Term';
import { formatDate, todayIso } from '@/shared/lib/format-utils';
import { Button } from '@/shared/ui/button';
import { SectionErrorBoundary } from '@/shared/components/error-boundary';
import type { PortfolioSnapshot } from '@/modules/portfolio/model/snapshot-schema';

const TeamTab = lazy(() => import('@/platform/auth/ui/TeamTab').then((m) => ({ default: m.TeamTab })));
const sampleIds = new Set(DEMO_SET_INDEX.flatMap((set) => set.projectIds));
const actionClass = 'h-auto min-h-9 max-w-full py-2 whitespace-normal print:hidden';

interface Step {
  title: string;
  state: 'Complete' | 'Open' | 'Not applicable' | 'Unavailable' | 'Loading';
  fact: string;
  href: string;
  action: string;
}

function Progress({ baseline, role }: { baseline: PortfolioSnapshot | undefined; role: UserRole | null }) {
  const all = useStore((s) => s.prismProjects);
  const plan = useStore((s) => s.prismPortfolio?.settings.capacityPlan);
  const reviews = useStore((s) => s.gateReviews);
  const loaded = useStore((s) => s.isGateReviewsHydrated);
  const failed = useStore((s) => s.loadFailures.includes('gateReviews'));
  const unread = useUnreadData();
  const unavailable = unread('gateReviews') || failed;
  const edit = allows(role, 'edit:projects');
  const projects = all.filter((p) => !sampleIds.has(p.id));
  const samples = all.length - projects.length;
  const open = projects.filter(isActiveProject);
  const count = open.length;
  const missing = open.filter((p) => !p.lead.trim());
  const first = missing[0];
  const eligible = open.filter((p) => isProductProject(p) && p.stage !== 'post-launch' && ecvGate(p) >= 2);
  const current = capturePortfolio(eligible, 'Current portfolio', 'current', new Date().toISOString());
  const issues = current.items.filter(({ ecv, warnings }) => ecv === null || warnings.length);
  const gap = issues[0];
  const problem = gap && eligible.find((p) => p.id === gap.id);
  const costIssue = problem && gap ? noEcvReason(problem) ?? gap.warnings[0] : null;

  const monday = mondayOf(todayIso());
  const bookings = new Set<string>();
  for (const week of plan ? staffingSchedule(plan, open).weeks : []) {
    if (week.monday < monday) continue;
    for (const load of week.loads.values()) {
      for (const { assignment } of load.assignments) bookings.add(assignment.projectId);
    }
  }
  const captured = new Set(baseline?.items.map((item) => item.id));
  const included = open.filter((project) => captured.has(project.id)).length;
  const ids = new Set(projects.map((p) => p.id));
  const decisions = unavailable || !loaded ? [] : reviews.filter((review) => ids.has(review.projectId));
  const approvals = decisions.filter((review) => review.decision === 'go' || review.decision === 'conditional-go').length;
  const latest = decisions.toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];

  const steps: Step[] = [
    {
      title: 'Open a project',
      state: count ? 'Complete' : 'Open',
      fact: count ? `${count} open ${count === 1 ? 'project' : 'projects'}` : 'Start with an idea or bring in existing work.',
      href: '/pipeline', action: edit && !count ? 'Add projects' : 'View pipeline',
    },
    {
      title: 'Name project leads',
      state: count && !first ? 'Complete' : 'Open',
      fact: count ? `${count - missing.length} of ${count} with a lead` : 'Each open project needs a point of contact.',
      href: first && edit ? editHref(first.id, 'lead') : '/pipeline',
      action: first && edit ? 'Assign lead' : 'View leads',
    },
    {
      title: 'Check financial inputs',
      state: !count ? 'Open' : !eligible.length ? 'Not applicable' : gap ? 'Open' : 'Complete',
      fact: eligible.length ? `${eligible.length - issues.length} of ${eligible.length} eligible projects valued without warnings${costIssue ? ' · ' + costIssue : ''}` :
        count ? 'No open projects require an ECV.' : 'Review costs and probabilities once a project can be valued.',
      href: gap ? `/pipeline/${encodeURIComponent(gap.id)}/financials` : '/dashboard?view=executive',
      action: gap ? 'Review estimates' : 'View values',
    },
    {
      title: 'Book a first assignment',
      state: bookings.size ? 'Complete' : 'Open',
      fact: count ? `${bookings.size} of ${count} with hours this week or later` : 'Set weekly availability and assign work to an open project.',
      href: '/capacity', action: 'View capacity',
    },
    {
      title: 'Record a gate decision',
      state: unavailable ? 'Unavailable' : !loaded ? 'Loading' : latest ? 'Complete' : 'Open',
      fact: unavailable ? 'Decision history unavailable.' : !loaded ? 'Reading gate decisions…' :
        latest ? `${decisions.length} ${decisions.length === 1 ? 'decision' : 'decisions'} · ${approvals} ${approvals === 1 ? 'approval' : 'approvals'} including conditional decisions` :
          'The gate meeting records a decision and its rationale.',
      href: latest ? reviewSheetPath(latest.projectId, latest.id) : '/portfolio/review?meeting=1',
      action: latest ? 'Latest decision' : 'View meeting',
    },
    {
      title: 'Save a review snapshot',
      state: count && included === count ? 'Complete' : 'Open',
      fact: baseline ? `${included} of ${count} open projects in the latest snapshot · ${formatDate(baseline.capturedAt)}` :
        'The first snapshot establishes a baseline for the next review.',
      href: '/portfolio#history', action: 'Portfolio History',
    },
  ];

  const complete = steps.filter(({ state }) => state === 'Complete').length;
  const applicable = steps.filter(({ state }) => state !== 'Not applicable').length;
  const firstOpen = steps.find((item) => item.state === 'Open');
  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p role="status" className="text-lg font-semibold text-primary tabular-nums">
          {complete} of {applicable} complete
        </p>
        {samples > 0 && <p className="text-muted-foreground">{samples} sample {samples === 1 ? 'project' : 'projects'} excluded</p>}
      </div>
      <ol aria-label="Setup steps" className="divide-y border-t">
        {steps.map((item) => (
          <li key={item.title} className="flex break-inside-avoid flex-wrap items-center justify-between gap-2 py-3 last:pb-0">
            <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{item.title}</span>
                <StatusBadge tone={item.state === 'Complete' ? 'success' : item.state === 'Unavailable' ? 'warning' :
                  item.state === 'Open' ? 'info' : 'neutral'}>{item.state}</StatusBadge>
              </div>
              <p className="text-muted-foreground"><TermText>{item.fact}</TermText></p>
            </div>
            <Button variant={item === firstOpen && edit ? 'default' : 'ghost'} className={actionClass} size="sm" asChild>
              <Link href={item.href}>{item.action}<ArrowRight aria-hidden="true" /></Link>
            </Button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function BrowserData() {
  const [pending, setPending] = useState(false);
  async function backup() {
    if (pending) return;
    setPending(true);
    try {
      const { exportPortfolio } = await import('@/composition/data/ui/export-portfolio');
      await exportPortfolio();
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <SectionHeader title="Browser storage" className="mb-0" />
      <p>This portfolio stays in this browser. Anyone using this browser profile can open it. Clearing site data removes the working copy.</p>
      <Button className={actionClass} size="sm" variant="outline" disabled={pending} onClick={() => void backup()}>
        <Download aria-hidden="true" />{pending ? 'Exporting…' : 'Export backup'}
      </Button>
      <p>Keep the JSON file private. Restore it in Settings under Data Management.</p>
      <Link className="font-medium underline underline-offset-4 print:hidden" href="/migration">Bring in project files</Link>
    </>
  );
}

const roleSummary: Record<UserRole, string> = {
  director: 'Directors manage access and portfolio settings, edit projects and record gate decisions.',
  evaluator: 'Evaluators score projects and submit ideas. A director changes projects and records decisions.',
  viewer: 'Viewers read and export portfolio reports and submit ideas. A director changes projects and records decisions.',
};

function SetupPanel({ team, role }: { team: boolean; role: UserRole | null }) {
  const [showTeam, setShowTeam] = useState(false);
  const unread = useUnreadData();
  const incomplete = unread('projects') || unread('portfolio');
  const director = team && role !== null && allows(role, 'manage:users');
  return (
    <section id="setup" tabIndex={-1} aria-labelledby="setup-title"
      className="@container min-w-0 scroll-mt-20 rounded-xl border bg-card p-4 text-sm wrap-anywhere shadow-sm sm:p-5">
      <SectionHeader id="setup-title" title="Workspace setup" />
      <div className="grid min-w-0 items-start gap-5 @min-[50rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] print:block">
        {incomplete ? <p role="status">Setup progress unavailable. Some project or portfolio records could not be read.</p> :
          <PortfolioBaseline>{(baseline) => <Progress role={role} baseline={baseline} />}</PortfolioBaseline>}
        <div className="flex min-w-0 flex-col items-start gap-3 rounded-lg border bg-muted/50 p-4 print:mt-4">
          {!team ? <BrowserData /> : (
            <>
              <SectionHeader title="Team access" className="mb-0" />
              {role && <p><strong>{roleLabel(role)}</strong> · {roleSummary[role]}</p>}
              <p>Signed-in members share this portfolio. Staffing assignments do not grant account access.</p>
              <PreviewNotice />
              <Button className={actionClass} variant="outline" asChild size="sm">
                <Link href="/auth/mfa-setup"><ShieldCheck aria-hidden="true" />Account security</Link>
              </Button>
              {director && (
                <Button className={actionClass} size="sm" aria-controls="setup-members" aria-expanded={showTeam} onClick={() => setShowTeam(!showTeam)}>
                  <Users aria-hidden="true" />{showTeam ? 'Close team settings' : 'Manage roles and invites'}
                </Button>
              )}
            </>
          )}
          <Link href="/dashboard?view=executive" className="font-medium underline underline-offset-4 print:hidden">Executive dashboard</Link>
        </div>
      </div>
      {director && (
        <div id="setup-members" hidden={!showTeam} className="mt-5 min-w-0 border-t pt-5 print:hidden">
          {showTeam && (
            <SectionErrorBoundary fallbackLabel="Team access">
              <p className="mb-4">Invite links work once and expire after seven days. Share each link privately before closing this panel.</p>
              <Suspense fallback={<p role="status">Loading team settings…</p>}><TeamTab /></Suspense>
            </SectionErrorBoundary>
          )}
        </div>
      )}
    </section>
  );
}

/** Changing accounts or losing director access discards any open membership and invitation data. */
export function WorkspaceSetup({ team }: { team: boolean }) {
  const role = useStore((s) => s.viewerRole);
  const viewer = useStore((s) => s.viewer?.id);
  if (team && !role) return <p role="status">Loading workspace permissions…</p>;
  return <SetupPanel key={JSON.stringify([role, viewer])} team={team} role={role} />;
}
