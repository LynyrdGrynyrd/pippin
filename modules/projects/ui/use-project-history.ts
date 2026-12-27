import { useEffect, useEffectEvent } from 'react';
import { useStore } from '@/composition/store';
import type { PrismProject } from '@/modules/projects/model';

/** A tab's in-memory drafts stay with the member, portfolio and project that started them. */
export function useProjectDraftKey(project?: PrismProject) {
  const member = useStore((state) => state.viewer?.id);
  const portfolio = useStore((state) => state.prismPortfolio);
  return JSON.stringify([member, portfolio?.id, portfolio?.createdAt, project?.id, project?.createdAt]);
}

/** Back and Forward don't unload the document or click a link. Capture before the router unmounts the form. */
export function useProjectHistory(active: boolean, capture: () => void) {
  const remember = useEffectEvent(capture);
  useEffect(() => {
    if (!active) return;
    const onHistory = () => remember();
    window.addEventListener('popstate', onHistory, true);
    return () => window.removeEventListener('popstate', onHistory, true);
  }, [active]);
}
