import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { useStore } from '@/composition/store';
import { localStorageDAL } from '@/composition/data/dal-client';
import { resetDALForTests, setDAL } from '@/composition/store/dal-provider';
import { savesSettled } from '@/composition/store/shared-records';
import { STORAGE_KEYS } from '@/platform/storage/client-storage';
import { axe } from 'vitest-axe';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { runInputs } from '@/modules/scenarios/model/funding-analysis';
import type { Scenario } from '@/modules/scenarios/model/scenario';
import { ScenarioPageContent } from '../ScenarioPageContent';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const SAVED: Scenario = {
  id: 'sc-saved',
  name: 'Saved',
  includedProjectIds: ['a', 'b'],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const stored = () => useStore.getState().scenarios.find((s) => s.id === SAVED.id);

async function loadSaved(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('combobox', { name: 'Load saved scenario' }));
  await user.click(screen.getByRole('option', { name: 'Saved' }));
}

describe('ScenarioPageContent', () => {
  // Radix Select calls these, and jsdom lacks them.
  beforeAll(() => {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.releasePointerCapture = () => undefined;
    Element.prototype.scrollIntoView = () => undefined;
  });

  beforeEach(() => {
    useStore.setState({
      prismProjects: [makeProject({ id: 'a', name: 'Alpha' }), makeProject({ id: 'b', name: 'Beta' })],
      scenarios: [SAVED],
      isScenariosHydrated: true,
    });
  });

  it('distinguishes saved names that overlap with each other or the built-in choices', async () => {
    const user = userEvent.setup();
    const scenarios = ['All open projects', 'New scenario', 'Previous run', 'Plan', 'Plan', 'Plan (1)']
      .map((name, i) => ({ ...SAVED, name, id: String(i) }));
    useStore.setState({ scenarios });
    render(<ScenarioPageContent />);
    await user.click(screen.getByRole('button', { name: 'Compare scenarios' }));
    const names = async (name: string) => {
      await user.click(screen.getByRole('combobox', { name }));
      const items = screen.getAllByRole('option').map((item) => item.textContent);
      await user.keyboard('{Escape}');
      expect(new Set(items).size).toBe(scenarios.length + 1);
      return items.slice(1);
    };
    const saved = await names('Load saved scenario');
    expect(saved).toEqual(await names('Compare with'));
    expect(saved).not.toContain('Previous run');
  });

  it('distinguishes missing cost estimates from an explicit zero and keeps closed projects out', async () => {
    const user = userEvent.setup();
    const blank = { ...makeProject().financials, devCost: 0, validationCost: 0, commercializationCost: 0, resourcesRemaining: 0 };
    const alpha = makeProject({ id: 'a', name: 'Alpha', financials: blank });
    const closed = makeProject({ id: 'b', name: 'Closed', status: 'completed' });
    useStore.setState({ prismProjects: [alpha, closed] });
    render(<ScenarioPageContent />);
    await loadSaved(user);
    await user.click(screen.getByRole('button', { name: 'None' }));
    await user.click(screen.getByRole('button', { name: 'Compare scenarios' }));
    const region = screen.getByRole('region', { name: 'Selection changes' });
    const removed = within(region).getByRole('list', { name: 'Removed' });
    expect(removed).toHaveTextContent('Costs not entered');
    expect(removed).not.toHaveTextContent(/Closed|\$0 cost/);
    expect(region).toHaveTextContent('No run recorded');
    expect(within(region).getByText('Cost ahead').parentElement).toHaveTextContent('—');
    const zero = makeProject({ ...alpha, financials: { ...blank, zeroCosts: ['devCost', 'validationCost', 'commercializationCost'] } });
    act(() => useStore.setState({ prismProjects: [zero, closed] }));
    expect(removed).toHaveTextContent('$0 cost');
    expect(within(region).getByText('Cost ahead').parentElement).not.toHaveTextContent('—');
  });

  it('compares against another saved selection at current values without changing the draft or store', async () => {
    const user = userEvent.setup();
    const beta = { ...SAVED, id: 'only-b', name: 'Just Beta', includedProjectIds: ['b'], optimizer: { budget: 1_800_000, method: 'exact' as const } };
    const { financials } = makeProject();
    const alpha = makeProject({ id: 'a', name: 'Alpha', status: 'red-flag',
      financials: { ...financials, resourcesRemaining: 1_800_000.01, ecv: 1_312_500 } });
    const projects = [alpha, makeProject({ id: 'b', name: 'Beta' })];
    useStore.setState({ scenarios: [SAVED, beta], prismProjects: projects });
    render(<ScenarioPageContent />);
    await user.click(screen.getByRole('checkbox', { name: /^Beta/ }));
    await user.type(screen.getByLabelText('Budget ($)'), '2000000');
    await user.click(screen.getByRole('button', { name: 'Compare scenarios' }));
    const region = screen.getByRole('region', { name: 'Selection changes' });
    const choice = within(region).getByRole('combobox', { name: 'Compare with' });
    expect(choice).toHaveTextContent('All open projects');
    await user.click(choice);
    await user.click(screen.getByRole('option', { name: 'Just Beta' }));
    expect(region).toHaveTextContent('+$0.01');
    expect(region).toHaveTextContent('+$200,000');
    expect(region).toHaveTextContent('$1,800,000');
    expect(region).toHaveTextContent('Highest total ECV (exact)');
    expect(region).toHaveTextContent('No run recorded');
    expect(within(region).getByRole('list', { name: 'Added' })).toHaveTextContent(/Alpha.*Red Flag/);
    expect(within(region).getByRole('list', { name: 'Removed' })).toHaveTextContent('Beta');
    expect(screen.getByLabelText('Budget ($)')).toHaveValue('2,000,000');
    expect(screen.getByLabelText('Scenario name')).toHaveValue('My Scenario');
    expect(screen.getByRole('checkbox', { name: /^Beta/ })).not.toBeChecked();
    expect(useStore.getState().scenarios).toEqual([SAVED, beta]);
    expect(await axe(region)).toHaveNoViolations();
    act(() => useStore.setState({ prismProjects: [{ ...alpha, financials: { ...alpha.financials, ecv: 1_012_500 } }, projects[1]!] }));
    expect(region).toHaveTextContent('-$100,000');
    act(() => useStore.setState({ scenarios: [SAVED] }));
    expect(region).toHaveTextContent('That saved scenario is no longer available.');
    expect(region).not.toHaveTextContent('-$100,000');
    await user.click(choice);
    await user.click(screen.getByRole('option', { name: 'All open projects' }));
    expect(region).toHaveTextContent('-$1,112,500');
  });

  it('compares a loaded draft to itself, then saves a separate alternative and keeps the reference intact', async () => {
    const user = userEvent.setup();
    render(<ScenarioPageContent />);
    await loadSaved(user);
    await user.click(screen.getByRole('button', { name: 'Compare scenarios' }));
    const region = screen.getByRole('region', { name: 'Selection changes' });
    expect(region).toHaveTextContent('Same projects in both selections.');
    await user.click(screen.getByRole('checkbox', { name: /^Alpha/ }));
    expect(within(region).getByRole('list', { name: 'Removed' })).toHaveTextContent('Alpha');
    await user.click(screen.getByRole('button', { name: 'Save a copy' }));
    const field = screen.getByRole('textbox', { name: 'Copy name' });
    await user.clear(field);
    await user.type(field, 'Beta only');
    await user.click(screen.getByRole('button', { name: 'Save copy' }));
    expect(stored()).toEqual(SAVED);
    expect(useStore.getState().scenarios.at(-1)).toMatchObject({ name: 'Beta only', includedProjectIds: ['b'] });
    expect(screen.getByLabelText('Scenario name')).toHaveValue('Beta only');
    expect(within(region).getByRole('combobox', { name: 'Compare with' })).toHaveTextContent('Saved');
  });

  it('uses the previous successful budget, even after an attempt that could not fund anything', async () => {
    const user = userEvent.setup();
    render(<ScenarioPageContent />);
    const run = async (amount: string) => {
      const budget = screen.getByLabelText('Budget ($)');
      await user.clear(budget);
      await user.type(budget, amount);
      await user.click(screen.getByRole('button', { name: 'Run' }));
    };
    await run('1800000');
    await run('3600000');
    await run('2');
    await user.click(screen.getByRole('button', { name: 'Compare scenarios' }));
    const region = screen.getByRole('region', { name: 'Selection changes' });
    expect(region).toHaveTextContent('Previous run');
    expect(region).toHaveTextContent('+$1,800,000');
    expect(region).toHaveTextContent('+$1,112,500');
    expect(region).toHaveTextContent('$3,600,000');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(region).toHaveTextContent('Same projects in both selections.');
    await loadSaved(user);
    expect(screen.queryByRole('region', { name: 'Selection changes' })).toBeNull();
  });

  it('keeps edits to a loaded scenario on screen until Update stores them', async () => {
    const user = userEvent.setup();
    render(<ScenarioPageContent />);
    await loadSaved(user);

    await user.click(screen.getByRole('checkbox', { name: /^Beta/ }));
    expect(screen.getByRole('checkbox', { name: /^Beta/ })).not.toBeChecked();
    expect(stored()?.includedProjectIds).toEqual(['a', 'b']);
    await user.click(screen.getByRole('button', { name: 'None' }));
    expect(stored()?.includedProjectIds).toEqual(['a', 'b']);

    await user.click(screen.getByRole('checkbox', { name: /^Alpha/ }));
    await user.click(screen.getByRole('button', { name: 'Update' }));
    expect(stored()?.includedProjectIds).toEqual(['a']);
  });

  async function editStoredScenario() {
    const user = userEvent.setup();
    window.localStorage.setItem(STORAGE_KEYS.scenarios, JSON.stringify([SAVED]));
    setDAL(localStorageDAL);
    onTestFinished(() => {
      resetDALForTests();
      window.localStorage.removeItem(STORAGE_KEYS.scenarios);
      vi.restoreAllMocks();
    });
    await useStore.getState().loadScenarios();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const update = vi.spyOn(localStorageDAL.scenarios, 'update');
    render(<ScenarioPageContent />);
    await loadSaved(user);
    await user.click(screen.getByRole('checkbox', { name: /^Beta/ }));
    return { user, update, button: screen.getByRole('button', { name: 'Update' }) };
  }

  it('retries the draft after a refused Update, including edits queued while it was saving', async () => {
    const { user, update, button } = await editStoredScenario();
    const first = Promise.withResolvers<void>();
    update.mockReturnValueOnce(first.promise);
    await user.click(button);
    await user.type(screen.getByLabelText('Scenario name'), ' alternative');
    await user.click(button);
    await act(async () => {
      first.reject(new Error('Could not write'));
      await savesSettled();
    });
    expect(stored()).toEqual(SAVED);
    expect(update).toHaveBeenCalledOnce();
    expect(screen.getByRole('checkbox', { name: /^Beta/ })).not.toBeChecked();
    await user.click(button);
    expect(await localStorageDAL.scenarios.get(SAVED.id)).toMatchObject({ name: 'Saved alternative', includedProjectIds: ['a'] });
  });

  it('never retries over another tab’s version after a conflict', async () => {
    const { user, update, button } = await editStoredScenario();
    const theirs = { ...SAVED, name: 'Theirs', updatedAt: '2026-12-02T00:00:00.000Z' };
    window.localStorage.setItem(STORAGE_KEYS.scenarios, JSON.stringify([theirs]));
    await user.click(button);
    await user.click(button);
    expect(update).toHaveBeenCalledOnce();
    expect(await localStorageDAL.scenarios.get(SAVED.id)).toEqual(theirs);
    expect(screen.getByLabelText('Scenario name')).toHaveValue('Theirs');
    expect(screen.getByRole('checkbox', { name: /^Beta/ })).toBeChecked();
  });

  // The database refuses a link to a project that is gone, and nobody could untick one no longer listed.
  it('saves no project deleted since it was ticked, and holds the page while a saved scenario is loaded', async () => {
    const user = userEvent.setup();
    const { container } = render(<ScenarioPageContent />);
    expect(container.querySelector('[data-editing="true"]')).toBeNull();
    act(() => useStore.setState((s) => ({ prismProjects: s.prismProjects.filter(({ id }) => id !== 'b') })));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(useStore.getState().scenarios.at(-1)?.includedProjectIds).toEqual(['a']);
    expect(container.querySelector('[data-editing="true"]')).not.toBeNull();
  });

  it('holds the page from the first change to a new scenario', async () => {
    const user = userEvent.setup();
    const { container } = render(<ScenarioPageContent />);
    const holds = () => container.querySelector('[data-editing="true"]') !== null;
    expect(holds()).toBe(false);
    await user.click(screen.getByRole('checkbox', { name: /^Beta/ }));
    expect(holds()).toBe(true);

    await loadSaved(user);
    await user.click(screen.getByRole('combobox', { name: 'Load saved scenario' }));
    await user.click(screen.getAllByRole('option')[0]!);
    expect(holds()).toBe(false);
    await user.type(screen.getByLabelText('Scenario name'), ' 2');
    expect(holds()).toBe(true);
  });

  it('deletes the loaded scenario after asking, and keeps focus on the page', async () => {
    const user = userEvent.setup();
    render(<ScenarioPageContent />);
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    await loadSaved(user);

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const ask = screen.getByRole('alertdialog', { name: 'Delete “Saved”?' });
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(stored()).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete Scenario' }));
    await waitFor(() => expect(stored()).toBeUndefined());
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.getByLabelText('Scenario name')).toHaveValue('My Scenario');
    await waitFor(() => expect(screen.getByLabelText('Scenario name')).toHaveFocus());
  });

  it('applies a budget run to the draft alone, and Undo puts the ticks back', async () => {
    const user = userEvent.setup();
    const { financials } = makeProject();
    useStore.setState({
      prismProjects: [
        makeProject({ id: 'a', name: 'Alpha', financials: { ...financials, ecv: 5_000_000, resourcesRemaining: 1_000_000 } }),
        makeProject({ id: 'b', name: 'Beta', financials: { ...financials, ecv: -807_000, resourcesRemaining: 1_000_000 } }),
      ],
    });
    render(<ScenarioPageContent />);
    await loadSaved(user);
    // One optimizer: one budget field and one Run on the page.
    expect(screen.getAllByRole('textbox', { name: /budget|constraint/i })).toHaveLength(1);
    await user.type(screen.getByLabelText('Budget ($)'), '9000000');
    await user.click(screen.getByRole('button', { name: 'Run' }));
    expect(screen.getByRole('checkbox', { name: /^Alpha/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /^Beta/ })).not.toBeChecked();
    expect(within(screen.getByRole('list', { name: 'Hold' })).getByText('Beta')).toBeInTheDocument();
    expect(stored()?.includedProjectIds).toEqual(['a', 'b']);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('checkbox', { name: /^Beta/ })).toBeChecked();

    // Stored with Update, a run can still be undone, and the next Update stores that.
    await user.click(screen.getByRole('button', { name: 'Run' }));
    await user.click(screen.getByRole('button', { name: 'Update' }));
    expect(stored()?.includedProjectIds).toEqual(['a']);
    expect(stored()?.optimizer).toMatchObject({ budget: 9_000_000, method: 'pi', inputs: [{ included: true }, { included: false }] });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.click(screen.getByRole('button', { name: 'Update' }));
    expect(stored()?.includedProjectIds).toEqual(['a', 'b']);
    expect(stored()).not.toHaveProperty('optimizer');
  });

  it('prevents saving the previous selection while the exact solver loads', async () => {
    const user = userEvent.setup();
    render(<ScenarioPageContent />);
    await user.click(screen.getByRole('combobox', { name: 'Method' }));
    await user.click(screen.getByRole('option', { name: /Highest total ECV/ }));
    await user.type(screen.getByLabelText('Budget ($)'), '2000000');
    const save = screen.getByRole('button', { name: 'Save' });
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(save).toBeDisabled();
    fireEvent.click(save);
    await screen.findByRole('button', { name: 'Undo' });
    expect(save).toBeEnabled();
    expect(useStore.getState().scenarios).toEqual([SAVED]);
  });

  it('restores the successful run with its selection, even after a failed attempt, and protects it on manual edits', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ScenarioPageContent />);
    const budget = () => screen.getByLabelText('Budget ($)');
    const method = () => screen.getByRole('combobox', { name: 'Method' });
    const run = () => user.click(screen.getByRole('button', { name: 'Run' }));
    await user.click(method());
    await user.click(screen.getByRole('option', { name: /Highest total ECV/ }));
    await user.type(budget(), '4539999');
    await run();
    await screen.findByRole('button', { name: 'Undo' });
    await user.clear(budget());
    await user.type(budget(), '1');
    await run();
    expect(screen.getByText(/Nothing fits/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const saved = useStore.getState().scenarios.at(-1);
    expect(saved?.optimizer).toMatchObject({ method: 'exact', budget: 4_539_999, inputs: [{ included: true }, { included: true }] });

    unmount();
    render(<ScenarioPageContent />);
    await user.click(screen.getByRole('combobox', { name: 'Load saved scenario' }));
    await user.click(screen.getByRole('option', { name: 'My Scenario' }));
    expect(budget()).toHaveValue('4,539,999');
    expect(method()).toHaveTextContent('Highest total ECV');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.getByText(/Current cost/)).toHaveTextContent('$4,539,999');
    await user.clear(budget());
    await user.type(budget(), '2000000');
    await user.click(method());
    await user.click(screen.getByRole('option', { name: /Rank by PI/ }));
    await run();
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(budget()).toHaveValue('4,539,999');
    expect(method()).toHaveTextContent('Highest total ECV');
    await user.click(screen.getByRole('button', { name: 'Update' }));
    expect(useStore.getState().scenarios.at(-1)?.optimizer).toEqual(saved?.optimizer);
    await user.click(screen.getByRole('button', { name: 'None' }));
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled();
    expect(useStore.getState().scenarios.at(-1)?.optimizer).toEqual(saved?.optimizer);
    await loadSaved(user);
    expect(budget()).toHaveValue('');
    expect(method()).toHaveTextContent('Rank by PI');
  });

  it('lets a role without edit:projects try scenarios but not save or delete them', async () => {
    const user = userEvent.setup();
    useStore.setState({ viewerRole: 'evaluator' });
    onTestFinished(() => useStore.setState({ viewerRole: null }));
    render(<ScenarioPageContent />);
    await loadSaved(user);
    await user.click(screen.getByRole('button', { name: 'Compare scenarios' }));
    expect(screen.getByRole('combobox', { name: 'Compare with' })).toHaveTextContent('Saved');
    expect(screen.queryByRole('button', { name: 'Save a copy' })).toBeNull();

    await user.click(screen.getByRole('checkbox', { name: /^Beta/ }));
    expect(screen.getByRole('checkbox', { name: /^Beta/ })).not.toBeChecked();
    expect(screen.queryByRole('textbox', { name: 'Scenario name' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Save|Update|Delete)$/ })).toBeNull();
  });

  it('keeps the required project and its budget on the original when making a manual copy', async () => {
    const user = userEvent.setup();
    const optimizer = { method: 'exact' as const, budget: 3_600_000, excludeOnHold: true,
      rules: [{ type: 'must' as const, projectId: 'a' }], inputs: runInputs(useStore.getState().prismProjects, ['a', 'b']) };
    useStore.setState({ scenarios: [{ ...SAVED, optimizer }] });
    render(<ScenarioPageContent />);
    await loadSaved(user);
    expect(screen.getByRole('button', { name: /Exclude projects on hold/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('checkbox', { name: /^Alpha/ }));
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled();
    expect(screen.getByText(/Must fund Alpha/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save a manual copy' }));
    await user.click(screen.getByRole('button', { name: 'Save copy' }));
    expect(stored()).toStrictEqual({ ...SAVED, optimizer });
    expect(useStore.getState().scenarios.at(-1)).not.toHaveProperty('optimizer');
    await loadSaved(user);
    expect(screen.getByLabelText('Budget ($)')).toHaveValue('3,600,000');
    expect(screen.getByRole('checkbox', { name: /^Alpha/ })).toBeChecked();
    act(() => useStore.setState({ prismProjects: [useStore.getState().prismProjects[1]!] }));
    expect(screen.getByText(/Inputs changed/)).toHaveTextContent('Alpha');
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Run' }));
    expect(await screen.findByText(/cannot fund Alpha/i)).toBeVisible();
    expect(stored()?.includedProjectIds).toEqual(['a', 'b']);
  });

  it('lists sensitivity and joint break-even in both the comparison and the printable brief', async () => {
    const user = userEvent.setup();
    const projects = useStore.getState().prismProjects;
    const optimizer = { method: 'exact' as const, budget: 3_600_000,
      rules: [{ type: 'joint' as const, projectId: 'a', otherId: 'b', amount: 100_000, reason: 'Use the same tooling' }],
      inputs: runInputs(projects, ['a', 'b']) };
    useStore.setState({ scenarios: [{ ...SAVED, optimizer }, { ...SAVED, id: 'alt', name: 'Alpha only', includedProjectIds: ['a'] }] });
    render(<ScenarioPageContent />);
    await loadSaved(user);
    await user.click(screen.getByRole('button', { name: 'Compare scenarios' }));
    await user.click(screen.getByRole('combobox', { name: 'Compare with' }));
    await user.click(screen.getByRole('option', { name: 'Alpha only' }));
    for (const brief of [false, true]) {
      if (brief) await user.click(screen.getByRole('button', { name: 'Funding brief' }));
      const region = screen.getByRole('region', { name: 'Selection changes' });
      expect(region).toHaveTextContent('+$1,212,500');
      expect(region).toHaveTextContent('Use the same tooling');
      expect(region).toHaveTextContent(/break-even/i);
      expect(region).toHaveTextContent('Pc');
    }
    expect(screen.getByRole('button', { name: 'Print brief' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Back to scenario' }));
    expect(screen.getByLabelText('Budget ($)')).toHaveValue('3,600,000');
  });

  it('retains an on-hold project as a separate restart decision with its gate terms and uncertain assumption', async () => {
    const user = userEvent.setup();
    const alpha = makeProject({ id: 'a', name: 'Film', status: 'on-hold',
      financials: { ...makeProject().financials, probabilityDevelopmentSuccess: 0.5 } });
    useStore.setState({
      prismProjects: [alpha], isGateReviewsHydrated: true, gateReviews: [{
        id: 'g', projectId: 'a', decision: 'hold', gateNumber: 4, reviewDate: '2026-11-20', rationale: 'Waiting on samples',
        attendees: [], deliverables: [], shouldMeet: [], mustMeet: [], createdAt: '', updatedAt: '',
        after: { status: 'on-hold', stage: 'development', gateNumber: 3,
          hold: { owner: 'Mina', reviewBy: '2027-01-20', reopenWhen: 'Obtain lab results' } },
      }],
    });
    render(<ScenarioPageContent />);
    await user.type(screen.getByLabelText('Budget ($)'), '2000000');
    await user.click(screen.getByRole('button', { name: 'Run' }));
    const funded = screen.getByRole('list', { name: 'Fund' });
    expect(funded).toHaveTextContent(/separate restart decision/i);
    expect(funded).toHaveTextContent('Mina');
    expect(funded).toHaveTextContent('Obtain lab results');
    expect(screen.getByText(/Pd at 50% unconfirmed/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Exclude projects on hold/ }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Run' }));
    expect(screen.getByRole('checkbox', { name: /^Film/ })).toBeChecked();
    expect(useStore.getState().prismProjects[0]?.status).toBe('on-hold');
  });
});
