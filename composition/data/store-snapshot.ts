import { useStore } from '@/composition/store';
import { makeEmptyPortfolio, type Portfolio } from '@/modules/portfolio/model/prism-portfolio';
import { withoutOrphans, type ReplaceAllSnapshot } from './replace-all-snapshot';

/** Everything the store shows, as a JSON export and a replace take it. */
export function storeSnapshot(full?: Portfolio): ReplaceAllSnapshot {
  const s = useStore.getState();
  const shown = s.prismPortfolio;
  if (shown?.snapshotIndex && (!full || shown.id !== full.id || shown.updatedAt !== full.updatedAt ||
      shown.snapshotIndex.length !== (full.snapshots?.length ?? 0) ||
      shown.snapshotIndex.some(({ id }, i) => full.snapshots?.[i]?.id !== id))) {
    throw new Error('The saved history changed or could not be read.');
  }
  return withoutOrphans({
    projects: s.prismProjects,
    ideas: s.prismIdeas,
    portfolio: shown?.snapshotIndex && full ? full : shown ?? makeEmptyPortfolio(s.portfolioSettings),
    gateReviews: s.gateReviews,
    postLaunchReviews: s.postLaunchReviews,
    scenarios: s.scenarios,
    objectives: s.objectives,
    scorecards: s.scorecards,
  }).data;
}
