import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { axe } from 'vitest-axe';
import 'vitest-axe/extend-expect';
import { toast } from 'sonner';
import * as csv from '@/shared/lib/download-csv';
import { localStorageDAL } from '@/composition/data/dal-client';
import { readPreviousData } from '@/composition/data/previous-data';
import { setDAL, resetDALForTests } from '@/composition/store/dal-provider';
import { useStore } from '@/composition/store';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { Pipeline as PipelinePageContent } from '@/composition/data/ui/Pipeline';

/** Next gives a component a replaced address later, in a transition: `deliver` is that moment. */
const address = vi.hoisted(() => ({ seen: '', listeners: new Set<() => void>() }));
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  const subscribe = (listener: () => void) => {
    address.listeners.add(listener);
    return () => address.listeners.delete(listener);
  };
  return {
    useRouter: () => ({ push: vi.fn() }),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => address.seen)),
  };
});
const deliver = (query = window.location.search) =>
  act(() => {
    address.seen = query;
    for (const listener of address.listeners) listener();
  });
/** Opens the pipeline at an address, as a link or a reload does. */
function openAt(query: string) {
  window.history.replaceState(null, '', `/pipeline${query}`);
  address.seen = query;
  return render(<PipelinePageContent />);
}

const PROJECTS = [
  makeProject({ id: 'a', name: 'Alpha', stage: 'development', innovationType: 'incremental' }),
  makeProject({ id: 'b', name: 'Beta', stage: 'development', innovationType: 'adjacent' }),
  makeProject({ id: 'c', name: 'Gamma', stage: 'scoping', innovationType: 'incremental' }),
];

function rowNames() {
  return within(screen.getByRole('table')).getAllByRole('row').slice(1).map((r) => within(r).getByRole('link').textContent);
}

describe('PipelinePageContent', () => {
  beforeEach(() => {
    useStore.setState({ prismProjects: [] });
    window.history.replaceState(null, '', '/pipeline');
    address.seen = '';
  });

  it('offers Add Project only to a role that may add one', () => {
    useStore.setState({ prismProjects: [], viewerRole: 'viewer' });
    onTestFinished(() => useStore.setState({ viewerRole: null }));
    render(<PipelinePageContent />);
    expect(screen.queryByRole('button', { name: 'Add Project' })).toBeNull();
  });

  it('says an empty portfolio is empty and offers one Add Project button', async () => {
    render(<PipelinePageContent />);

    expect(screen.getByText('No projects yet')).toBeInTheDocument();
    expect(screen.queryByText('No projects match your filters')).not.toBeInTheDocument();
    const add = screen.getAllByRole('button', { name: 'Add Project' });
    expect(add).toHaveLength(1);
    await userEvent.click(add[0]!);
    expect(screen.getByRole('dialog', { name: 'New Project' })).toBeInTheDocument();
  });

  it('starts filtered to the stage and type a chart link asked for', () => {
    useStore.setState({ prismProjects: PROJECTS });
    openAt('?stage=development&type=incremental');

    expect(rowNames()).toEqual(['Alpha']);
  });

  it('leaves an AI-adoption project out of an innovation-type filter', () => {
    const copilot = { ...PROJECTS[0]!, id: 'ai', name: 'Formulation Copilot', trackType: 'ai-adoption' as const, processVariant: 'rapid' as const };
    useStore.setState({ prismProjects: [...PROJECTS, copilot] });
    openAt('?type=incremental');

    expect(rowNames()).toEqual(['Alpha', 'Gamma']);
  });

  it('filters by status', () => {
    useStore.setState({ prismProjects: [...PROJECTS, makeProject({ id: 'k', name: 'Killed One', status: 'killed' })] });
    openAt('?status=killed');

    expect(rowNames()).toEqual(['Killed One']);
  });

  it('filters by search query', async () => {
    useStore.setState({ prismProjects: PROJECTS });
    render(<PipelinePageContent />);

    await userEvent.type(screen.getByPlaceholderText('Search projects...'), 'alp');

    expect(rowNames()).toEqual(['Alpha']);
  });

  it('offers Clear filters when the filters leave no project', async () => {
    useStore.setState({ prismProjects: PROJECTS });
    openAt('?stage=launch');

    expect(screen.getByText('No projects match your filters')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(rowNames()).toHaveLength(3);
  });

  it('focuses the search once Clear filters has gone with the filters', async () => {
    const user = userEvent.setup();
    useStore.setState({ prismProjects: PROJECTS });
    render(<PipelinePageContent />);
    const search = screen.getByPlaceholderText('Search projects...');

    await user.type(search, 'zzzzqqq');
    screen.getByRole('button', { name: 'Clear filters' }).focus();
    await user.keyboard('{Enter}');

    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
    expect(search).toHaveFocus();
    expect(search).toHaveValue('');
  });

  it('writes the search, the sort and the layout to the address, and opens the same way from it', async () => {
    const user = userEvent.setup();
    useStore.setState({ prismProjects: PROJECTS });
    const { unmount } = render(<PipelinePageContent />);
    await user.type(screen.getByPlaceholderText('Search projects...'), 'a');
    await user.click(screen.getByRole('button', { name: 'Name' }));
    expect(rowNames()).toEqual(['Gamma', 'Beta', 'Alpha']);
    expect(window.location.search).toBe('?q=a&dir=desc');
    unmount();

    openAt(window.location.search);
    expect(screen.getByPlaceholderText('Search projects...')).toHaveValue('a');
    expect(rowNames()).toEqual(['Gamma', 'Beta', 'Alpha']);
  });

  it('keeps what is typed when Next delivers an earlier address late', async () => {
    const user = userEvent.setup();
    useStore.setState({ prismProjects: PROJECTS });
    render(<PipelinePageContent />);
    const search = screen.getByPlaceholderText('Search projects...');

    await user.type(search, 'be');
    const early = window.location.search;
    await user.type(search, 'ta');
    deliver(early);
    expect(search).toHaveValue('beta');
    deliver();
    expect(search).toHaveValue('beta');
  });

  it("drops a chart link's query when Clear filters is pressed", async () => {
    useStore.setState({ prismProjects: PROJECTS });
    openAt('?stage=launch');

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(window.location.href).toMatch(/\/pipeline$/);
  });

  it('takes the filters of a new link, and Back brings the earlier ones', () => {
    useStore.setState({ prismProjects: PROJECTS });
    openAt('?stage=scoping');
    expect(rowNames()).toEqual(['Gamma']);

    deliver('?stage=development');
    expect(rowNames()).toEqual(['Alpha', 'Beta']);
    deliver('?stage=scoping');
    expect(rowNames()).toEqual(['Gamma']);
    deliver('');
    expect(rowNames()).toHaveLength(3);
  });

  it('leaves killed and completed projects out, says how many, and shows them in one click', async () => {
    const user = userEvent.setup();
    useStore.setState({
      prismProjects: [...PROJECTS, makeProject({ id: 'k', name: 'Killed One', status: 'killed' }), makeProject({ id: 'd', name: 'Done One', status: 'completed' })],
    });
    render(<PipelinePageContent />);
    expect(rowNames()).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(screen.getByRole('status')).toHaveTextContent('3 of 5 projects');
    expect(screen.queryByRole('button', { name: /^Clear/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Show 2 killed or completed' }));
    expect(rowNames()).toEqual(['Alpha', 'Beta', 'Done One', 'Gamma', 'Killed One']);
    expect(screen.getByRole('status')).toHaveTextContent('5 of 5 projects');
    expect(window.location.search).toBe('?status=all');

    await user.click(screen.getByRole('button', { name: 'Hide killed and completed' }));
    expect(rowNames()).toHaveLength(3);
    expect(window.location.search).toBe('');
  });

  it('says so when every project has ended, and offers no filter to clear', () => {
    useStore.setState({ prismProjects: [makeProject({ status: 'killed' })] });
    render(<PipelinePageContent />);
    expect(screen.getByText('No projects under way')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show 1 killed or completed' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
  });

  it('lets the toolbar wrap on a phone, so the view toggle stays on screen', () => {
    useStore.setState({ prismProjects: PROJECTS });
    render(<PipelinePageContent />);

    const toolbar = screen.getByRole('button', { name: 'Export CSV' }).parentElement!;
    expect(toolbar).toContainElement(screen.getByRole('button', { name: 'Grid view' }));
    expect(toolbar).toHaveClass('flex-wrap');
  });

  it('says no project matches in the Page view too, and offers Clear filters', async () => {
    useStore.setState({ prismProjects: PROJECTS });
    render(<PipelinePageContent />);
    await userEvent.click(screen.getByRole('button', { name: 'Portfolio on a Page view' }));

    await userEvent.type(screen.getByPlaceholderText('Search projects...'), 'zzzz');
    expect(screen.getByText('No projects match your filters')).toBeInTheDocument();
    expect(screen.queryByText('No projects yet.')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('button', { name: 'Portfolio on a Page view' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('row').length).toBeGreaterThan(3);
  });

  describe('stage filter', () => {
    const copilot = makeProject({ id: 'ai', name: 'Formulation Copilot', stage: 'development', trackType: 'ai-adoption', processVariant: 'rapid' });
    const STAGED = [
      makeProject({ id: 'pl', name: 'Post', stage: 'post-launch' }),
      ...PROJECTS,
      copilot,
      makeProject({ id: 'dc', name: 'Disco', stage: 'discovery' }),
    ];

    it('lists stages in process order, named as the table names them, and keeps the menu open', async () => {
      const user = userEvent.setup();
      useStore.setState({ prismProjects: STAGED });
      render(<PipelinePageContent />);

      await user.click(screen.getAllByRole('button', { name: 'Stage' }).find((b) => b.getAttribute('aria-haspopup') === 'menu')!);
      const items = () => screen.getAllByRole('menuitemcheckbox');
      expect(items().map((i) => i.textContent)).toEqual([
        'Discovery',
        'Scoping',
        'Development',
        'Acquisition and Testing (Stage 2)',
        'Post-Launch',
      ]);

      await user.click(items()[2]!);
      await user.click(items()[0]!);
      expect(screen.getByRole('menu')).toBeInTheDocument();
      expect(items()[2]).toHaveAttribute('aria-checked', 'true');
      expect(items()[0]).toHaveAttribute('aria-checked', 'true');
    });

    it('filters Development apart from a RAPID project in the same stored stage', () => {
      useStore.setState({ prismProjects: STAGED });
      openAt('?stage=development');

      expect(rowNames()).toEqual(['Alpha', 'Beta']);
    });
  });
});

describe('Pipeline actions', { timeout: 20_000 }, () => {
  const button = (name: string) => screen.getByRole('button', { name });
  const checkbox = (name: string) => screen.getByRole('checkbox', { name });
  beforeEach(async () => {
    localStorage.clear();
    setDAL(localStorageDAL);
    await Promise.all(PROJECTS.map((project) => localStorageDAL.projects.create(project)));
    useStore.setState({ prismProjects: PROJECTS, viewerRole: null, loadFailures: [] });
    onTestFinished(() => {
      vi.restoreAllMocks();
      localStorage.clear();
      resetDALForTests();
      useStore.setState({ viewerRole: null, loadFailures: [] });
    });
  });

  it('shows the applied filters and removes one without losing the search or keyboard focus', async () => {
    openAt('?stage=development&type=incremental&q=a');
    const user = userEvent.setup();
    button('Remove Incremental filter').focus();
    await user.keyboard('{Enter}');
    expect(rowNames()).toEqual(['Alpha', 'Beta']);
    expect(screen.getByRole('textbox', { name: 'Search projects' })).toHaveFocus();
    expect(window.location.search).toBe('?q=a&stage=development');
  });

  it('exports only filtered or selected results and drops a hidden selection permanently', async () => {
    const download = vi.spyOn(csv, 'downloadCsv').mockImplementation(() => {});
    const user = userEvent.setup();
    openAt('?stage=development');
    await user.click(button('Export 2 to CSV'));
    expect(download.mock.lastCall?.[1]).toContain('Alpha');
    expect(download.mock.lastCall?.[1]).not.toContain('Gamma');
    await user.click(checkbox('Select all 2 shown projects'));
    await user.click(button('Name'));
    await user.type(screen.getByRole('textbox', { name: 'Search projects' }), 'alp');
    await user.clear(screen.getByRole('textbox', { name: 'Search projects' }));
    expect(checkbox('Select Beta')).not.toBeChecked();
    expect(checkbox('Select Alpha')).toBeChecked();
    expect(checkbox('Select all 2 shown projects')).toBePartiallyChecked();
    await user.click(button('Export selected to CSV'));
    expect(download.mock.lastCall?.[1]).toContain('Alpha');
    expect(download.mock.lastCall?.[1]).not.toContain('Beta');
    await user.click(button('Clear selection'));
    expect(checkbox('Select all 2 shown projects')).toHaveFocus();
  });

  it('allows viewers to select for export only and refuses any short export', async () => {
    useStore.setState({ viewerRole: 'viewer', loadFailures: ['ideas'] });
    const download = vi.spyOn(csv, 'downloadCsv').mockImplementation(() => {});
    openAt('');
    await userEvent.click(checkbox('Select Alpha'));
    expect(screen.queryByRole('button', { name: 'Assign people' })).toBeNull();
    await userEvent.click(button('Export selected to CSV'));
    await userEvent.click(button('Export CSV'));
    expect(download).not.toHaveBeenCalled();
  });

  it('previews the exact projects, excludes unchanged records and keeps the previous copies for Undo', async () => {
    const user = userEvent.setup();
    openAt('?stage=development');
    checkbox('Select all 2 shown projects').focus();
    await user.keyboard(' ');
    await user.click(button('Assign people'));
    const dialog = within(await screen.findByRole('dialog', { name: 'Assign people' }, { timeout: 10_000 }));
    expect(dialog.getByText('Alpha')).toBeVisible();
    expect(dialog.getByText('Beta')).toBeVisible();
    expect(dialog.queryByText('Gamma')).toBeNull();
    const lead = dialog.getByRole('textbox', { name: 'New project lead' });
    await user.type(lead, 'John Lead');
    expect(dialog.getByRole('button', { name: 'Apply changes' })).toBeDisabled();
    await user.clear(lead);
    await user.type(lead, '  Morgan  ');
    expect(useStore.getState().prismProjects).toEqual(PROJECTS);
    expect(await axe(screen.getByRole('dialog'))).toHaveNoViolations();
    await user.click(button('Update 2 projects'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const projects = await localStorageDAL.projects.list();
    expect(projects.find((p) => p.id === 'a')).toMatchObject({ lead: 'Morgan', financials: { ecv: 1112500 } });
    expect(projects.find((p) => p.id === 'b')?.lead).toBe('Morgan');
    expect(projects.find((p) => p.id === 'c')?.lead).toBe('John Lead');
    expect(readPreviousData()).toMatchObject({ writes: [{ id: 'a' }, { id: 'b' }] });
  });

  it('refuses the entire assignment if a reviewed project changed in another tab', async () => {
    const user = userEvent.setup();
    const error = vi.spyOn(toast, 'error');
    openAt('?stage=development');
    await user.click(checkbox('Select all 2 shown projects'));
    await user.click(button('Assign people'));
    await user.click(await screen.findByRole('button', { name: 'Sponsor' }, { timeout: 10_000 }));
    await user.type(screen.getByRole('textbox', { name: 'New sponsor' }), 'Kai');
    await localStorageDAL.projects.update('b', { ...PROJECTS[1]!, sponsor: 'Lee', updatedAt: '2026-03-20T00:00:00.000Z' });
    await user.click(button('Update 2 projects'));
    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringMatching(/changed/i)));
    const projects = await localStorageDAL.projects.list();
    expect(projects.find((p) => p.id === 'a')?.sponsor).toBe('Jane Sponsor');
    expect(projects.find((p) => p.id === 'b')?.sponsor).toBe('Lee');
    expect(readPreviousData()).toBeNull();
  });
});
