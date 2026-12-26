import type { SharedData } from '@/composition/data/shared-data';
import type { AppStore } from './index';

/** Each kind's records as the store holds them. */
export const recordsShown = (s: AppStore): Record<SharedData, readonly { id: string; updatedAt: string }[]> => ({
  projects: s.prismProjects,
  ideas: s.prismIdeas,
  portfolio: s.prismPortfolio ? [s.prismPortfolio] : [],
  gateReviews: s.gateReviews,
  postLaunchReviews: s.postLaunchReviews,
  scenarios: s.scenarios,
  objectives: s.objectives,
  scorecards: s.scorecards,
});

/** A confirmation covers exactly these records. The store and the DAL can order the same list differently. */
export function recordVersions(records: ReturnType<typeof recordsShown>): string {
  const kinds = (Object.keys(records) as SharedData[]).sort();
  return JSON.stringify(kinds.map((kind) => [...records[kind]]
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    .map(({ id, updatedAt }) => [id, updatedAt])));
}
