import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import 'vitest-axe/extend-expect';
import { noteUnreadRecords } from '@/composition/data/unread-records';
import { useStore } from '@/composition/store';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { Header } from '../Header';

vi.mock('next/navigation', () => ({ usePathname: () => '/dashboard' }));
vi.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'light', setTheme: vi.fn() }) }));
vi.mock('@/shared/ui/sidebar', () => ({
  SidebarTrigger: () => <button>Sidebar</button>,
  useSidebar: () => ({ isMobile: false, open: true, openMobile: false }),
}));

const search = () => screen.getByRole('button', { name: 'Search projects and pages' });

describe('Search projects and pages', { timeout: 20000 }, () => {
  beforeEach(() => {
    useStore.setState({
      isHydrated: true,
      loadFailures: [],
      prismProjects: [
        makeProject({ id: 'one', name: 'Recycled Film', lead: 'Júlia' }),
        makeProject({ id: 'two', name: 'Laser-Marking' }),
      ],
    });
  });

  it('moves selection with the arrows, follows the selected link and restores focus on Escape', async () => {
    const user = userEvent.setup();
    render(<Header frameworkNames={{}} />);
    const trigger = search();
    trigger.focus();
    await user.keyboard('{Control>}k{/Control}');
    const input = await screen.findByRole('combobox', {}, { timeout: 10000 });
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: 'portfolio' } });
    const portfolio = screen.getByRole('option', { name: /Portfolio$/, selected: true });
    expect(portfolio).toHaveAttribute('href', '/portfolio');
    expect(input).toHaveAttribute('aria-activedescendant', portfolio.id);
    await user.keyboard('{ArrowUp}');
    const review = screen.getByRole('option', { name: /Portfolio Review/, selected: true });
    expect(review).toHaveAttribute('href', '/portfolio/review');
    await user.keyboard('{ArrowDown}');
    expect(portfolio).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await user.keyboard('{Meta>}k{/Meta}');
    const reopened = await screen.findByRole('combobox', {}, { timeout: 10000 });
    expect(reopened).toHaveValue('');
    fireEvent.change(reopened, { target: { value: 'laser marking' } });
    const project = screen.getByRole('option', { selected: true });
    expect(project).toHaveAttribute('href', '/pipeline/two');
    const clicked = vi.fn((event: MouseEvent) => event.preventDefault());
    project.addEventListener('click', clicked);
    await user.keyboard('{Enter}');
    expect(clicked).toHaveBeenCalledOnce();
  });

  it('searches names, leads and tags together without requiring exact accents and clears a stale selection', async () => {
    const user = userEvent.setup();
    render(<Header frameworkNames={{}} />);
    await user.click(search());
    const input = await screen.findByRole('combobox', {}, { timeout: 10000 });
    fireEvent.change(input, { target: { value: 'film julia hardware' } });
    expect(screen.getByRole('option', { selected: true })).toHaveAttribute('href', '/pipeline/one');
    await user.type(input, ' xyz{Enter}');
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(screen.queryByRole('option')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/no matches/i);
  });

  it('keeps exact matches reachable in a thousand projects, with a bounded result list', async () => {
    const user = userEvent.setup();
    useStore.setState({ prismProjects: Array.from({ length: 1000 }, (_, i) =>
      makeProject({ id: String(i), name: i === 999 ? 'Film' : 'Film ' + i }),
    ) });
    render(<Header frameworkNames={{}} />);
    await user.click(search());
    await user.type(await screen.findByRole('combobox', {}, { timeout: 10000 }), 'film');
    expect(screen.getByRole('option', { selected: true })).toHaveAttribute('href', '/pipeline/999');
    expect(screen.getAllByRole('option').length).toBeLessThan(20);
    expect(screen.getByRole('status')).toHaveTextContent(/of 1,?000 projects/);
    const input = screen.getByRole('combobox');
    await user.click(screen.getByRole('button', { name: 'Next projects' }));
    expect(input).toHaveFocus();
    expect(screen.getByRole('option', { selected: true })).toHaveAttribute('href', '/pipeline/11');
    expect(screen.getByRole('status')).toHaveTextContent(/13–24/);
    await user.click(screen.getByRole('button', { name: 'Previous projects' }));
    expect(screen.getByRole('option', { selected: true })).toHaveAttribute('href', '/pipeline/999');
  });

  it('opens the meeting directly and resets the list when the search is cleared', async () => {
    const user = userEvent.setup();
    render(<Header frameworkNames={{}} />);
    await user.click(search());
    const input = await screen.findByRole('combobox', {}, { timeout: 10000 });
    fireEvent.change(input, { target: { value: 'meeting' } });
    expect(screen.getByRole('option', { selected: true })).toHaveAttribute('href', '/portfolio/review?meeting=1');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveFocus();
    expect(input).toHaveValue('');
    expect(screen.getByRole('option', { name: /Recycled Film/ })).toBeVisible();
  });

  it('withholds unavailable projects but keeps pages accessible', async () => {
    const user = userEvent.setup();
    useStore.setState({ isHydrated: false });
    render(<Header frameworkNames={{}} />);
    await user.click(search());
    const dialog = await screen.findByRole('dialog', {}, { timeout: 10000 });
    expect(within(dialog).getByRole('status')).toHaveTextContent(/loading projects/i);
    expect(screen.queryByRole('option', { name: /Film/ })).toBeNull();
    act(() => useStore.setState({ isHydrated: true, loadFailures: ['projects'] }));
    expect(screen.getByRole('status')).toHaveTextContent(/projects unavailable/i);
    expect(screen.queryByRole('option', { name: /Film/ })).toBeNull();
    expect(screen.getByRole('option', { name: /Capacity/ })).toHaveAttribute('href', '/capacity');
    expect(await axe(dialog)).toHaveNoViolations();
  });

  it('withholds partial project results until the unread records are restored, while page links stay usable', async () => {
    const user = userEvent.setup();
    render(<Header frameworkNames={{}} />);
    await user.click(search());
    const input = await screen.findByRole('combobox', {}, { timeout: 10000 });
    fireEvent.change(input, { target: { value: 'film' } });
    expect(screen.getByRole('option', { name: /Recycled Film/ })).toBeVisible();
    try {
      act(() => noteUnreadRecords('projects', 1, 3));
      expect(screen.getByRole('status')).toHaveTextContent(/projects unavailable/i);
      expect(screen.queryByRole('option', { name: /Recycled Film/ })).toBeNull();
      fireEvent.change(input, { target: { value: 'capacity' } });
      expect(screen.getByRole('option', { name: /Capacity/ })).toHaveAttribute('href', '/capacity');
    } finally {
      act(() => noteUnreadRecords('projects', 0, 3));
    }
    fireEvent.change(input, { target: { value: 'film' } });
    expect(screen.getByRole('option', { name: /Recycled Film/ })).toBeVisible();
  });

  it('leaves the keyboard to editors and other dialogs and protects unfinished inline edits', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<><Header frameworkNames={{}} /><textarea /></>);
    const editor = screen.getByRole('textbox');
    expect(fireEvent.keyDown(editor, { key: 'k', ctrlKey: true })).toBe(true);
    rerender(<><Header frameworkNames={{}} /><div role="dialog" /></>);
    expect(fireEvent.keyDown(document, { key: 'K', metaKey: true })).toBe(true);
    rerender(<><Header frameworkNames={{}} /><form data-editing="true" /></>);
    await user.click(search());
    const dialog = await screen.findByRole('dialog', {}, { timeout: 10000 });
    expect(within(dialog).getByText(/new tab/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: /Recycled Film/ })).toHaveAttribute('target', '_blank');
    expect(within(dialog).getByRole('option', { name: /Capacity/ })).toHaveAttribute('target', '_blank');
  });
});
