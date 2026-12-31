import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { toast } from 'sonner';
import { axe } from 'vitest-axe';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '@/composition/store';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import type { LaunchOddsTable, LaunchReference } from '@/modules/financials/model';
import type { PrismProject } from '@/modules/projects/model';
import { FinancialModelingView } from '../FinancialModelingView';

// Points whose odds are known by heart, so that a table learned again changes no test: ln 3 is 3 to 1, or 75%.
vi.mock('@/modules/financials/model/launch-odds-data', () => {
  const learned = { average: 0.5, names: 100 };
  const LAUNCH_ODDS: LaunchOddsTable = {
    version: 'today',
    questions: [
      { id: 'productType', label: 'Product type', about: 'name', answers: [{ id: '3', label: 'Cosmetics' }, { id: '7', label: 'Machines' }] },
      { id: 'company', label: 'Company', about: 'company', answers: [{ id: 'us-llc', label: 'US LLC' }, { id: 'abroad', label: 'Company abroad' }] },
      { id: 'filedBefore', label: 'Trademarks filed before', about: 'company', answers: [{ id: '0', label: 'None' }, { id: '5-19', label: '5 to 19' }, { id: '500+', label: '500 or more' }] },
    ],
    launch: { ...learned, base: 0, filed: [2004, 2010], points: { productType: [Math.log(3), 0], company: [0, -Math.log(3)], filedBefore: [0, 0, 0] } },
    survival: { ...learned, base: 0, filed: [1994, 2003], points: { productType: [0, Math.log(3)], company: [0, 0], filedBefore: [0, 0, 0] } },
    counted: [['3', '5-19', 4809, 2247], ['7', '5-19', 29, 20]],
    described: { words: { cream: [-110, 0] }, same: {} },
  };
  return { LAUNCH_ODDS };
});
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

const ANSWERS = { productType: '3', company: 'us-llc', filedBefore: '5-19' };
const reference = (change: Partial<LaunchReference> = {}): LaunchReference => ({ answers: ANSWERS, launch: 0.75, survival: 0.5, version: 'today', at: '2026-12-01T12:00:00.000Z', ...change });
const projectWith = (launchReference?: LaunchReference, overrides: Partial<PrismProject> = {}) => makeProject({ ...overrides, financials: { ...makeProject().financials, ...(launchReference && { launchReference }) } });

const financials = () => useStore.getState().prismProjects.find(({ id }) => id === 'proj-1')!.financials;
const openButton = () => screen.getByRole('button', { name: 'Names like this one' });
const block = async () => (await screen.findByRole('heading', { name: 'Names like this one' })).parentElement!;
const dialog = () => screen.findByRole('dialog', { name: 'Names like this one' });
const question = (name: string) => screen.getByRole('combobox', { name });
const save = () => screen.getByRole('button', { name: 'Save' });

function show(...projects: PrismProject[]) {
  useStore.setState({ prismProjects: projects });
  return { user: userEvent.setup(), ...render(<FinancialModelingView projectId="proj-1" />) };
}
async function choose(user: UserEvent, name: string, answer: string) {
  await user.click(question(name));
  await user.click(await screen.findByRole('option', { name: answer }));
}

describe('Names like this one', () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
    // jsdom has none, and the select asks for it.
    Element.prototype.hasPointerCapture = () => false;
  });

  it('is one button until its questions have answers, and not there for an AI-adoption project', () => {
    const { unmount } = show(projectWith());
    expect(openButton()).toBeInTheDocument();
    expect(screen.queryByText(/reached the market/)).toBeNull();
    unmount();
    show(projectWith(undefined, { trackType: 'ai-adoption', processVariant: 'rapid' }));
    expect(screen.queryByRole('button', { name: 'Names like this one' })).toBeNull();
  });

  it('answers no question for anybody, shows no odds until all have an answer, and follows each answer', async () => {
    const { user } = show(projectWith());
    await user.click(openButton());
    const odds = within(await dialog()).getByRole('status');
    for (const name of ['Product type', 'Company', 'Trademarks filed before']) expect(question(name)).toHaveTextContent('Choose');
    await choose(user, 'Product type', 'Cosmetics');
    await choose(user, 'Company', 'US LLC');
    expect(odds).toHaveTextContent('— reached the market (all names: 50%)— of those were still registered 7.5 years later (all names: 50%)');
    expect(save()).toBeDisabled();

    await choose(user, 'Trademarks filed before', '5 to 19');
    expect(odds).toHaveTextContent('75% reached the market (all names: 50%)50% of those were still registered 7.5 years later');
    await choose(user, 'Company', 'Company abroad');
    expect(odds).toHaveTextContent('50% reached the market');
    await choose(user, 'Product type', 'Machines');
    expect(odds).toHaveTextContent('25% reached the market (all names: 50%)75% of those');
  });

  it('is saved by itself: it fills no chance, offers no Use, and moves the focus to the button that took its place', async () => {
    const { user } = show(projectWith());
    const before = financials();
    await user.click(openButton());
    await dialog();
    await choose(user, 'Product type', 'Cosmetics');
    await choose(user, 'Company', 'US LLC');
    await choose(user, 'Trademarks filed before', '5 to 19');
    expect(screen.queryByRole('button', { name: /^Use/ })).toBeNull();
    await user.click(save());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const { launchReference, ...rest } = financials();
    expect(launchReference).toEqual({ answers: ANSWERS, launch: expect.closeTo(0.75, 12), survival: 0.5, version: 'today', at: expect.stringMatching(/^\d{4}-.*Z$/) });
    const { probabilityTechnicalSuccess: _pt, probabilityOverallSuccess: _ps, riskReturnRatio: _rrr, ...inputs } = rest;
    expect(inputs).toEqual(before);
    expect(await screen.findByRole('button', { name: 'Change answers' })).toHaveFocus();

    const shown = await block();
    expect(shown).toHaveTextContent('75% reached the market');
    expect(shown).toHaveTextContent('50% of those were still registered 7.5 years later');
    expect(shown).toHaveTextContent('2,247 of 4,809 names for cosmetics, from companies with 5 to 19 earlier filings, reached the market');
    expect(shown).toHaveTextContent('Of names the US trademark office allowed. It counts names put to use, not products that made money.');
    expect(within(shown).getByRole('link', { name: 'How accurate is this?' })).toHaveAttribute('href', '/methodology/launch-odds');
    expect(within(shown).queryByRole('button', { name: /^Use/ })).toBeNull();
  });

  it('says so where the odds were far off when they were tested', async () => {
    const { unmount } = show(projectWith(reference({ answers: { ...ANSWERS, filedBefore: '500+' } })));
    expect(await block()).toHaveTextContent('(all names: 50%)When tested, this was about 10 points too low for companies with 500 or more earlier filings');
    unmount();
    show(projectWith(reference()));
    expect(await block()).not.toHaveTextContent('When tested');
  });

  it('starts the questions about the company from the latest answers in the portfolio, and only those', async () => {
    const older = projectWith(reference({ answers: { ...ANSWERS, company: 'us-llc', filedBefore: '0' }, at: '2026-11-01T12:00:00.000Z' }), { id: 'older' });
    const latest = projectWith(reference({ answers: { ...ANSWERS, company: 'abroad' } }), { id: 'latest' });
    const { user } = show(projectWith(), latest, older);
    await user.click(openButton());
    await dialog();
    expect(question('Company')).toHaveTextContent('Company abroad');
    expect(question('Trademarks filed before')).toHaveTextContent('5 to 19');
    expect(question('Product type')).toHaveTextContent('Choose');
  });

  it('opens on its own answers to change them, and asks before it drops a change', async () => {
    const { user } = show(projectWith(reference()), projectWith(reference({ answers: { ...ANSWERS, company: 'abroad' }, at: '2026-12-20T12:00:00.000Z' }), { id: 'latest' }));
    await user.click(await screen.findByRole('button', { name: 'Change answers' }));
    await dialog();
    expect(question('Company')).toHaveTextContent('US LLC');
    await choose(user, 'Product type', 'Machines');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(financials().launchReference).toEqual(reference());
  });

  it('takes a description if there is one, says which of its words count, and stores it', async () => {
    const { user } = show(projectWith(reference()));
    await user.click(await screen.findByRole('button', { name: 'Change answers' }));
    const odds = within(await dialog()).getByRole('status');
    const what = screen.getByRole('textbox', { name: 'What it is, in a few words (optional)' });
    await user.type(what, ' night creams ');
    // ln 3 less 1.1 is about 0.
    expect(odds).toHaveTextContent('50% reached the market');
    expect(odds).toHaveTextContent('Words that count: creams');
    await user.click(save());
    await waitFor(() => expect(financials().launchReference).toMatchObject({ answers: ANSWERS, what: 'night creams', launch: expect.closeTo(0.5, 2) }));
    expect(await block()).toHaveTextContent('50% reached the market');

    await user.click(screen.getByRole('button', { name: 'Change answers' }));
    await user.clear(await screen.findByRole('textbox', { name: 'What it is, in a few words (optional)' }));
    await user.click(save());
    await waitFor(() => expect(financials().launchReference).not.toHaveProperty('what'));
  });

  it('is removed with its key, and Undo brings it back', async () => {
    const { user } = show(projectWith(reference()));
    await user.click(await screen.findByRole('button', { name: 'Remove Names like this one' }));
    expect(financials()).not.toHaveProperty('launchReference');
    expect(openButton()).toHaveFocus();
    const [said, options] = vi.mocked(toast).mock.calls[0]!;
    expect(said).toBe('Names like this one removed');
    act(() => (options as unknown as { action: { onClick: () => void } }).action.onClick());
    expect(financials().launchReference).toEqual(reference());
  });

  it("shows today's odds for answers saved with an older table, and leaves the stored ones as they were", async () => {
    const old = reference({ launch: 0.31, survival: 0.92, version: 'last year' });
    show(projectWith(old));
    const shown = await block();
    expect(shown).toHaveTextContent('75% reached the market (all names: 50%)50% of those');
    expect(financials().launchReference).toEqual(old);
  });

  it('shows a question the table has changed since as not answered', async () => {
    const { user } = show(projectWith(reference({ answers: { ...ANSWERS, productType: '99', gone: 'x' } })));
    const shown = await block();
    expect(shown).toHaveTextContent('— reached the market (all names: 50%)— of those');
    expect(shown).toHaveTextContent('Not answered: Product type');
    expect(shown).not.toHaveTextContent(/ of \S+ names for /);
    await user.click(screen.getByRole('button', { name: 'Change answers' }));
    await dialog();
    expect(question('Product type')).toHaveTextContent('Choose');
    expect(question('Company')).toHaveTextContent('US LLC');
    await choose(user, 'Product type', 'Machines');
    await user.click(save());
    // Too few machines were counted to say how many.
    await waitFor(() => expect(financials().launchReference?.answers).toEqual({ ...ANSWERS, productType: '7' }));
    expect(await block()).not.toHaveTextContent(/ of \S+ names for /);
  });

  it('works from the keyboard', async () => {
    const { user } = show(projectWith());
    openButton().focus();
    await user.keyboard('{Enter}');
    await dialog();
    expect(question('Company')).toHaveFocus();
    for (const press of ['{Enter}{Enter}', '{Enter}{ArrowDown}{Enter}', 'cream', '{Enter}{Enter}']) {
      await user.keyboard(press);
      await user.tab();
    }
    await user.tab();
    expect(save()).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(financials().launchReference).toMatchObject({ answers: ANSWERS, what: 'cream' }));
  });

  it('has no accessibility violations, answered or in its dialog', async () => {
    const { user } = show(projectWith(reference()));
    expect(await axe(await block())).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Change answers' }));
    expect(await axe(await dialog())).toHaveNoViolations();
  });
});
