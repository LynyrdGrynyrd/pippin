import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportToJson } from '@/composition/data/import-export';
import { DEMO_SETS } from '@/composition/demo/demo-sets';
import { useStore } from '@/composition/store';
import { clearAllRequest, importRequest, startFreshRequest } from '../replace-all-requests';

const [sample] = DEMO_SETS;
const portfolio = { ...sample.portfolio, id: 'own' };
const objectives = sample.objectives.map((objective) => ({ ...objective, portfolioId: portfolio.id }));
const updatedAt = '2027-01-01T00:00:00Z';

describe('values kept in a replacement prepared before the dialog reloads', () => {
  beforeEach(() => {
    useStore.setState({ prismPortfolio: portfolio, portfolioSettings: portfolio.settings, objectives });
  });
  afterEach(() => useStore.setState(useStore.getInitialState()));

  it.each([
    { action: 'Clear All', makeRequest: clearAllRequest },
    { action: 'Start Fresh', makeRequest: startFreshRequest },
  ])('$action checks settings and discards objectives', ({ makeRequest }) => {
    const request = makeRequest();
    useStore.setState({ objectives: [] });
    expect(request.stillCurrent?.()).toBe(true);

    useStore.setState({ prismPortfolio: { ...portfolio, updatedAt } });
    expect(request.stillCurrent?.()).toBe(false);
  });

  it('checks the settings and every retained CSV objective regardless of list order', async () => {
    const request = await importRequest(new File(['name\nNew project'], 'projects.csv'), 'csv');
    if (!('snapshot' in request)) throw new Error('Expected a CSV replacement');
    useStore.setState({ objectives: objectives.toReversed() });
    expect(request.stillCurrent?.()).toBe(true);

    useStore.setState({ objectives: [{ ...objectives[0]!, updatedAt }, ...objectives.slice(1)] });
    expect(request.stillCurrent?.()).toBe(false);
    useStore.setState({ objectives: objectives.slice(1) });
    expect(request.stillCurrent?.()).toBe(false);
    useStore.setState({ objectives, prismPortfolio: { ...portfolio, id: 'other' } });
    expect(request.stillCurrent?.()).toBe(false);
  });

  it('checks the settings only when the JSON file has no portfolio of its own', async () => {
    const json = (withPortfolio: boolean) => exportToJson({
      portfolio: withPortfolio ? portfolio : null, projects: [], ideas: [], objectives: [], gateReviews: [], postLaunchReviews: [], scenarios: [], scorecards: [],
    });
    const withSettings = await importRequest(new File([json(true)], 'full.json'), 'json');
    const withoutSettings = await importRequest(new File([json(false)], 'partial.json'), 'json');
    if (!('snapshot' in withSettings) || !('snapshot' in withoutSettings)) throw new Error('Expected JSON replacements');

    useStore.setState({ prismPortfolio: null });
    expect(withSettings.stillCurrent).toBeUndefined();
    expect(withoutSettings.stillCurrent?.()).toBe(false);
  });
});
