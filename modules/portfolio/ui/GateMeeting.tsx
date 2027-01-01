'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Presentation, Printer } from 'lucide-react';
import { useStore } from '@/composition/store';
import { byRecorded, currentHold, reviewGate, type GateReviewRecord } from '@/modules/gates/model';
import { GateActions } from '@/modules/gates/ui/GateActions';
import { DecisionMinutes } from '@/modules/gates/ui/DecisionMinutes';
import { decisionText, holdText } from '@/modules/gates/ui/gate-review-meta';
import { useGateAgenda } from '@/modules/gates/ui/use-gate-monitor';
import type { PrismProject } from '@/modules/projects/model';
import { PageHeader } from '@/shared/components/PageHeader';
import { SectionHeader } from '@/shared/components/SectionHeader';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { formatDate, todayIso } from '@/shared/lib/format-utils';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { staffingSchedule } from '@/modules/portfolio/model/capacity';
import { MeetingBrief } from './MeetingBrief';
import { MeetingComparison } from './MeetingComparison';

const BoardPackView = dynamic(() => import('./BoardPackView'), { loading: () => <p role="status">Preparing board pack…</p> });

type Flagged = ReturnType<typeof useGateAgenda>['flagged'];

interface MeetingOptions {
  initialTab: 'agenda' | 'actions' | 'pack';
  workbook: ReactNode;
  exportProblem: () => string | null;
}

export function GateMeeting({ gateReviewsUnreadable, ...options }: MeetingOptions & { gateReviewsUnreadable: boolean }) {
  const projects = useStore((s) => s.prismProjects);
  const reviews = useStore((s) => s.gateReviews);
  const { ready, unavailable, flagged } = useGateAgenda(projects, gateReviewsUnreadable);
  if (!ready) {
    return (
      <>
        <PageHeader title="Portfolio Review" />
        <p role="status">{unavailable ? 'Gate agenda unavailable. Some records could not be read.' : 'Loading gate reviews…'}</p>
        <Link className="underline" href="/portfolio/review">Back to review</Link>
      </>
    );
  }
  return <Meeting {...options} projects={projects} reviews={reviews} flagged={flagged} />;
}

/** Freeze the order and gate on entry. A decision must never move the next project under the pointer. */
function Meeting({ projects, reviews, flagged, initialTab, workbook, exportProblem }: MeetingOptions & { projects: PrismProject[]; reviews: GateReviewRecord[]; flagged: Flagged }) {
  const portfolio = useStore((s) => s.prismPortfolio);
  const plan = portfolio?.settings.capacityPlan;
  const clashes = useMemo(() => plan ? staffingSchedule(plan, projects).clashes : [], [plan, projects]);
  const latest = useMemo(() => new Map(reviews.toSorted(byRecorded).map((r) => [r.projectId, r])), [reviews]);
  const [existing] = useState(() => new Set(reviews.map((review) => review.id)));
  const [queue] = useState(() => {
    const first = new Set(flagged.map(({ project }) => project.id));
    return [...flagged.map(({ project }) => project), ...projects.filter((p) => !first.has(p.id))].flatMap((project) => {
      const gate = reviewGate(project);
      return gate === null ? [] : [{ id: project.id, name: project.name, gate, previous: latest.get(project.id)?.id }];
    });
  });
  const [tab, setTab] = useState<string>(initialTab);
  const [showPack, setShowPack] = useState(initialTab === 'pack');
  const [minutesDay, setMinutesDay] = useState(todayIso);
  const packButton = useRef<HTMLButtonElement>(null);
  const brief = useRef<HTMLElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(false);
  // Radix uses orientation for arrow keys. Follow the tab layout, including enlarged text.
  useEffect(() => {
    const list = tabs.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setStacked(getComputedStyle(list).display === 'grid'));
    observer.observe(list);
    return () => observer.disconnect();
  }, [showPack]);
  const [position, setPosition] = useState(0);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = active.current;
    const list = button?.closest('ol');
    if (!button || !list) return;
    const row = button.getBoundingClientRect();
    const box = list.getBoundingClientRect();
    if (row.top < box.top) list.scrollTop -= box.top - row.top;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
  }, [position, tab]);
  const [query, setQuery] = useState('');
  const [excluded, setExcluded] = useState(new Set<string>());
  const byId = new Map(projects.map((project) => [project.id, project]));
  const signals = new Map(flagged.map((item) => [item.project.id, item]));
  const entries = queue.map((item, index) => {
    const project = byId.get(item.id);
    const review = latest.get(item.id);
    const changed = item.previous !== review?.id;
    const decision = changed && review?.gateNumber === item.gate && !existing.has(review.id) ? review : undefined;
    return { ...item, index, project, changed, decision, name: project?.name ?? item.name };
  });
  const current = entries[position];
  const hold = current?.project && currentHold(current.project, reviews);
  const visible = entries.filter((entry) => entry.name.toLowerCase().includes(query.trim().toLowerCase()));
  const printLabel = tab === 'agenda' ? 'Print brief' : tab === 'compare' ? 'Print comparison' : tab === 'actions' ? 'Print actions' : 'Print minutes';

  if (showPack) {
    return <BoardPackView projects={projects} reviews={reviews} name={portfolio?.name || 'Portfolio'} today={todayIso()} day={minutesDay}
      plan={plan} flagged={flagged} excluded={excluded} workbook={workbook} exportProblem={exportProblem}
      returnToReview={initialTab === 'pack'} onBack={() => {
        setShowPack(false);
        requestAnimationFrame(() => packButton.current?.focus());
      }} />;
  }

  return (
    <article data-wide className="@container mx-auto grid w-full max-w-[100rem] grid-cols-1 gap-4 wrap-anywhere print:gap-2">
      <PageHeader title="Portfolio Review" label={<StatusBadge tone="info" icon={Presentation}>Gate meeting</StatusBadge>} actions={
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button ref={packButton} size="sm" variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={() => setShowPack(true)}>Board pack</Button>
          <Button size="sm" variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={() => window.print()} disabled={tab === 'agenda' && !current}>
            <Printer aria-hidden="true" /> {printLabel}
          </Button>
          <Button asChild variant="outline" size="sm"><Link href="/portfolio/review">End meeting</Link></Button>
        </div>
      } />
      <Tabs orientation={stacked ? 'vertical' : 'horizontal'} value={tab} onValueChange={setTab} className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList ref={tabs} aria-label="Gate meeting" className="max-w-full @max-[24rem]:[&>button]:px-2 @max-[19rem]:grid @max-[19rem]:h-auto @max-[19rem]:w-full print:hidden">
            <TabsTrigger value="agenda">Agenda</TabsTrigger>
            <TabsTrigger value="compare">What if</TabsTrigger>
            <TabsTrigger value="decisions">Decisions</TabsTrigger>
            <TabsTrigger value="actions">Actions</TabsTrigger>
          </TabsList>
          <p className="text-sm wrap-anywhere text-muted-foreground">{[portfolio?.name, formatDate(todayIso())].filter(Boolean).join(' · ')}</p>
        </div>
        <TabsContent value="agenda" className="mt-4">
          {!current ? <p>No projects awaiting a gate</p> : (
            <div className="grid gap-4 grid-cols-1 @min-[48rem]:grid-cols-[minmax(16rem,28%)_minmax(0,1fr)] xl:gap-6 print:block">
              <nav aria-label="Meeting agenda" className="min-w-0 print:hidden">
                <select aria-label="Select agenda project" className="h-11 w-full rounded-md border bg-card px-2 text-base @min-[48rem]:hidden"
                  value={position} onChange={(e) => setPosition(Number(e.target.value))}>
                  {entries.map(({ id, name, index, decision }) => (
                    <option key={id} value={index}>{index + 1} · {name}{decision && ' · ' + decisionText(decision)}</option>
                  ))}
                </select>
                <SectionHeader title="Review order" className="@max-[48rem]:hidden" />
                {entries.length > 8 && (
                  <Input type="search" className="mb-2 @max-[48rem]:hidden" aria-label="Search agenda" placeholder="Search agenda" value={query} onChange={(e) => setQuery(e.target.value)} />
                )}
                <a href="#decision-brief" onClick={(event) => { event.preventDefault(); brief.current?.focus(); }}
                  className="sr-only rounded-sm text-sm font-medium underline focus:not-sr-only focus:block focus:p-2 @max-[48rem]:hidden">
                  Skip to decision brief
                </a>
                <ol className="max-h-[60dvh] divide-y overflow-y-auto rounded-lg border bg-card @max-[48rem]:hidden">
                  {visible.map(({ id, name, gate, index, decision }) => {
                    const count = signals.get(id)?.signals.length ?? 0;
                    return (
                      <li key={id}>
                        <button ref={position === index ? active : null} aria-current={position === index ? 'step' : undefined}
                          className={cn('flex w-full gap-3 border-l-4 p-3 text-left text-sm wrap-anywhere hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
                            position === index ? 'border-primary bg-primary/5' : 'border-transparent')}
                          onClick={(event) => {
                            setPosition(index);
                            if (event.detail === 0) brief.current?.focus();
                          }}>
                          <span className="shrink-0 tabular-nums text-muted-foreground">{String(index + 1).padStart(2, '0')}</span>
                          <span className="min-w-0">
                            <span className="block font-medium">{name}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                              Gate {gate} · {decision ? <><CheckCircle2 aria-hidden="true" className="size-3" />{decisionText(decision)}</> : count + (count === 1 ? ' monitor flag' : ' monitor flags')}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
                {!visible.length && <p role="status" className="py-2 @max-[48rem]:hidden">No matching projects.</p>}
              </nav>
              <section id="decision-brief" ref={brief} aria-labelledby="brief-title" tabIndex={-1}
                className="min-w-0 scroll-mt-16 space-y-3 rounded-md outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                <SectionHeader id="brief-title" title="Decision brief" className="sr-only" />
                <div className="flex items-center justify-between gap-2 print:hidden">
                  <Button variant="outline" size="sm" className="max-sm:px-2" aria-label="Previous project" disabled={position === 0} onClick={() => { setQuery(''); setPosition(position - 1); }}>
                    <ChevronLeft aria-hidden="true" /> <span className="@max-[16rem]:sr-only">Previous</span>
                  </Button>
                  <p className="text-sm tabular-nums" aria-live="polite">
                    {position + 1} of {entries.length}<span className="sr-only"> · {current.name}</span>
                  </p>
                  <Button variant="outline" size="sm" aria-label="Next project" disabled={position === entries.length - 1} onClick={() => { setQuery(''); setPosition(position + 1); }}>
                    <span className="@max-[16rem]:sr-only">Next</span> <ChevronRight aria-hidden="true" />
                  </Button>
                </div>
                {current.project ? (
                  <MeetingBrief key={current.id} project={current.project} gate={current.gate} changed={current.changed}
                    previous={current.previous ?? null} decision={current.decision} hold={hold && holdText(hold)}
                    clashes={clashes.filter((load) => load.assignments.some(({ assignment }) => assignment.projectId === current.id))} />
                ) : <p role="status">This project is no longer available.</p>}
              </section>
            </div>
          )}
        </TabsContent>
        <TabsContent value="compare" className="mt-4">
          <MeetingComparison projects={projects} excluded={excluded} onChange={setExcluded} />
        </TabsContent>
        <TabsContent value="decisions" className="mt-4">
          <DecisionMinutes projects={projects} reviews={reviews} initialDay={minutesDay} onDayChange={setMinutesDay} />
        </TabsContent>
        <TabsContent value="actions" className="mt-4">
          <GateActions projects={projects} reviews={reviews} exportProblem={exportProblem} />
        </TabsContent>
      </Tabs>
    </article>
  );
}
