import { useEffectEvent, useLayoutEffect, useRef } from 'react';
import { useStore } from '@/composition/store';
import type { PrismProject } from '@/modules/projects/model';

/** A tab's in-memory drafts stay with the member, portfolio and project that started them. */
export function useProjectDraftKey(project?: PrismProject) {
  const member = useStore((state) => state.viewer?.id);
  const portfolio = useStore((state) => state.prismPortfolio);
  return JSON.stringify([member, portfolio?.id, portfolio?.createdAt, project?.id, project?.createdAt]);
}

/**
 * Next may unmount the page from its own popstate handler before the form gets
 * that event. By layout cleanup the destination is in the address bar, but the
 * form still owns all of its values. Save and deliberate discard can also
 * navigate, so they finish the draft before changing pages.
 */
export function useProjectHistory(active: boolean, capture: () => void) {
  const remember = useEffectEvent(capture);
  const finished = useRef(false);
  useLayoutEffect(() => {
    if (!active) return;
    finished.current = false;
    const from = window.location.pathname;
    return () => {
      if (!finished.current && window.location.pathname !== from) remember();
    };
  }, [active]);
  return () => { finished.current = true; };
}
