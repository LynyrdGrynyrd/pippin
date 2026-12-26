'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { useStore } from '@/composition/store';
import { isActiveProject, isProductProject, type PrismProject } from '@/modules/projects/model';
import { focusPageHeading } from '@/shared/lib/focus';
import { FLAGSHIP_ID } from './flagship';

export interface TourStep {
  /** The project page the step is on, after `/pipeline/[id]`. */
  page: '' | '/prism' | '/one-pager';
  /** The `data-tour` name of what the step points at. */
  target: string;
  title: string;
  text: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    page: '',
    target: 'ecv',
    title: 'What the project is worth',
    text: 'Expected commercial value (ECV) adjusts the payoff for risk and future costs.',
  },
  {
    page: '/prism',
    target: 'prism-score',
    title: 'Its PRISM score',
    text: 'Rate 20 questions from 1 to 10. The score out of 100 appears once you complete all 7 criteria.',
  },
  {
    page: '',
    target: 'gate-reviews',
    title: 'The gate decision',
    text: 'Record the decision and why. Only Go or Conditional Go can move a project to the next stage.',
  },
  {
    page: '/one-pager',
    target: 'print',
    title: 'The gate one-pager',
    text: 'Select Finish, then Print to bring the project’s figures and review signals to the meeting.',
  },
];

const START = '/dashboard?tour';
const TARGET_WAIT_MS = 5000;

/** Starts the tour from a button on the dashboard. Next follows the History API, so no router is needed. */
export function startTour(): void {
  window.history.pushState(null, '', START);
}

function eligible(project: PrismProject): boolean {
  return isProductProject(project) && isActiveProject(project);
}

/** Prefer the sample flagship while it is open, otherwise walk the first open product project. */
export function tourProjectId(projects: readonly PrismProject[]): string | undefined {
  return (projects.find((p) => p.id === FLAGSHIP_ID && eligible(p)) ?? projects.find(eligible))?.id;
}

/** The target once it is on the page and has a size, or null when it doesn't come. */
async function findTarget(name: string, signal: AbortSignal): Promise<HTMLElement | null> {
  for (let waited = 0; waited < TARGET_WAIT_MS && !signal.aborted; waited += 100) {
    const element = document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
    if (element && element.getClientRects().length > 0) return element;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

/**
 * The guided tour, on the real pages of one project. The address holds the step (`?tour=2`), so
 * Back, a reload and a link all work. It lives in the app shell, which stays while the pages change;
 * driver.js loads with the first step.
 */
export function GuidedTour() {
  const router = useRouter();
  const pathname = usePathname();
  const step = useSearchParams().get('tour');
  const isHydrated = useStore((s) => s.isHydrated);
  const routeId = /^\/pipeline\/([^/]+)/.exec(pathname)?.[1];
  const projectId = useStore((s) => {
    if (step === null || !s.isHydrated) return undefined;
    if (!routeId) return tourProjectId(s.prismProjects);
    // A saved URL can outlive its project. Never silently switch to someone else's project.
    return s.prismProjects.find((p) => p.id === routeId && eligible(p))?.id;
  });
  // Which way to go on when a step has to be skipped.
  const goingBack = useRef(false);

  useEffect(() => {
    if (step === null || !isHydrated) return;
    const leave = () => router.replace(pathname, { scroll: false });
    if (!projectId) {
      toast(routeId ? 'The tour is unavailable for this project.' : 'The tour needs an open product project. Add one or load sample data first.');
      leave();
      return;
    }
    const href = (index: number) => `/pipeline/${projectId}${TOUR_STEPS[index]?.page ?? ''}?tour=${index + 1}`;
    const index = Number(step) - 1;
    const current = TOUR_STEPS[index];
    if (!current || pathname !== `/pipeline/${projectId}${current.page}`) {
      router.replace(href(0));
      return;
    }

    const last = TOUR_STEPS.length - 1;
    const search = new AbortController();
    let popover: { destroy: () => void } | undefined;
    const close = () => {
      popover?.destroy();
      focusPageHeading();
      leave();
    };
    void findTarget(current.target, search.signal).then(async (element) => {
      if (search.signal.aborted) return;
      if (!element) {
        goingBack.current &&= index > 0;
        const next = index + (goingBack.current ? -1 : 1);
        if (next > last) leave();
        else router.replace(href(next));
        return;
      }
      const { showTourStep } = await import('./tour-popover');
      if (search.signal.aborted) return;
      popover = showTourStep({
        element,
        steps: TOUR_STEPS,
        index,
        onNext: () => {
          goingBack.current = false;
          if (index === last) close();
          else router.push(href(index + 1));
        },
        onBack: () => {
          // The driver accepts Left even when the first step's Back button is disabled.
          if (index === 0) return;
          goingBack.current = true;
          router.push(href(index - 1));
        },
        onClose: close,
      });
    });
    return () => {
      search.abort();
      popover?.destroy();
    };
  }, [step, pathname, routeId, projectId, isHydrated, router]);

  return null;
}
