import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { useStore } from '@/composition/store';
import EnterprisePage from '../page';

vi.mock('next/link', () => ({ default: 'a' }));

beforeEach(() => {
  useStore.setState({ isHydrated: true, isGateReviewsHydrated: true, viewerRole: null, loadFailures: [], prismPortfolio: MATERIALS_SET.portfolio, prismProjects: MATERIALS_SET.projects });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  useStore.setState(useStore.getInitialState());
});

it('shows the working agenda and weekly capacity instead of rollout instructions', async () => {
  vi.stubEnv('NEXT_PUBLIC_AUTH_ENABLED', 'false');
  const { container } = render(<EnterprisePage />);
  expect(screen.getByRole('link', { name: 'Plan capacity' })).toHaveAttribute('href', '/capacity');
  expect(screen.getByRole('link', { name: 'Review sources' })).toHaveAttribute('href', '/migration');
  expect(screen.getByRole('link', { name: 'Open review' })).toHaveAttribute('href', '/portfolio/review');
  const staffing = screen.getByRole('region', { name: 'Staffing' });
  for (const text of ['Kenji Watanabe', '8 h short', '40 h assigned', '32 h available']) expect(staffing).toHaveTextContent(text);
  const agenda = screen.getByRole('region', { name: /Gate agenda/ });
  expect(within(agenda).getAllByRole('link')[0]).toHaveAttribute('href', expect.stringMatching(/one-pager$/));
  expect(screen.queryByText('Owner decisions')).toBeNull();
  expect(screen.queryByText('View changes')).toBeNull();
  expect(await axe(container)).toHaveNoViolations();
}, 20_000);

it('distinguishes an empty portfolio, no clashes, and an unreadable gate history', () => {
  useStore.setState({ prismProjects: [], prismPortfolio: null });
  render(<EnterprisePage />);
  expect(screen.getByText('No projects yet')).toBeVisible();
  expect(screen.getByText('No assignments yet')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Download portfolio workbook' })).toBeNull();
  const portfolio = MATERIALS_SET.portfolio;
  const capacityPlan = { ...portfolio.settings.capacityPlan!, assignments: portfolio.settings.capacityPlan!.assignments.slice(0, 1) };
  act(() => useStore.setState({
    prismProjects: MATERIALS_SET.projects, loadFailures: ['gateReviews'],
    prismPortfolio: { ...portfolio, settings: { ...portfolio.settings, capacityPlan } },
  }));
  expect(screen.getByText('No staffing clashes')).toBeVisible();
  expect(screen.getByText(/Gate agenda unavailable/)).toBeVisible();
  expect(screen.queryByRole('region', { name: /Gate agenda/ })).toBeNull();
});

it('a director can page through just one record and losing the role clears the view', async () => {
  vi.stubEnv('NEXT_PUBLIC_AUTH_ENABLED', 'true');
  useStore.setState({ viewerRole: 'director' });
  const entry = {
    id: 72, at: 1800000000000, name: 'Kai', actor: 'user1', entity: 'projects',
    action: 'update', fields: 'financials,version', recordId: 'sample/a',
  };
  const request = vi.fn().mockResolvedValueOnce(Response.json({ entries: [entry], next: 72 }))
    .mockResolvedValueOnce(Response.json({ entries: [{ ...entry, action: 'create', id: 2, fields: '' }], next: null }));
  vi.stubGlobal('fetch', request);
  const { container } = render(<EnterprisePage />);
  fireEvent.change(screen.getByLabelText('Record ID'), { target: { value: 'sample/a' } });
  fireEvent.click(screen.getByText('View changes'));
  const update = await screen.findByText('Project updated');
  const summary = update.closest('summary')!;
  expect(summary).toHaveTextContent('2 fields');
  expect(summary).toHaveTextContent('Kai');
  expect(summary).toHaveTextContent('sample/a');
  expect(summary).not.toHaveTextContent('user1');
  expect(summary.querySelector('time')).toHaveAttribute('datetime', new Date(entry.at).toISOString());
  expect(screen.getByText('Kai (user1)')).not.toBeVisible();
  fireEvent.click(summary);
  expect(await screen.findByText('Kai (user1)')).toBeVisible();
  expect(screen.getByText('financials, version')).toBeVisible();
  expect(screen.getByText(new Date(entry.at).toISOString())).toBeVisible();
  expect(request.mock.calls[0]?.[0]).toBe('/api/dal/audit?record=sample%2Fa');
  expect(await axe(container)).toHaveNoViolations();
  fireEvent.click(screen.getByText('Older changes'));
  fireEvent.click(await screen.findByText('Project created'));
  expect(await screen.findByText('create · projects')).toBeVisible();
  expect(screen.getByText('1 earlier event')).toBeVisible();
  expect(request.mock.calls[1]?.[0]).toBe('/api/dal/audit?record=sample%2Fa&before=72');
  act(() => useStore.setState({ viewerRole: 'viewer' }));
  expect(screen.queryByText('Kai (user1)')).toBeNull();
  expect(screen.queryByLabelText('Record ID')).toBeNull();
}, 20_000);

it('finds a project by name, keeps its current name alongside the audit ID, and clears the filter', async () => {
  vi.stubEnv('NEXT_PUBLIC_AUTH_ENABLED', 'true');
  useStore.setState({ viewerRole: 'director' });
  const project = MATERIALS_SET.projects[0]!;
  const entry = {
    id: 72, at: 1800000000000, name: 'Kai', actor: 'user1', entity: 'projects',
    action: 'update', fields: 'lead', recordId: project.id,
  };
  const request = vi.fn().mockResolvedValueOnce(Response.json({ entries: [entry], next: 72 }))
    .mockResolvedValueOnce(Response.json({ entries: [], next: null }));
  vi.stubGlobal('fetch', request);
  const { container } = render(<EnterprisePage />);
  const chooser = screen.getByRole('combobox', { name: 'Project' });
  expect(within(chooser).getByRole('option', { name: project.name })).toHaveValue(project.id);
  fireEvent.change(chooser, { target: { value: project.id } });
  expect(screen.getByLabelText('Record ID')).toHaveValue(project.id);
  fireEvent.click(screen.getByText('View changes'));
  const row = (await screen.findByText('update · projects')).closest('li');
  expect(screen.getByText('Project lead updated')).toBeVisible();
  expect(row).toHaveTextContent(project.name);
  expect(row).toHaveTextContent(project.id);
  expect(request.mock.calls[0]?.[0]).toBe('/api/dal/audit?record=' + project.id);
  expect(await axe(container)).toHaveNoViolations();
  act(() => useStore.setState({ prismProjects: [] }));
  expect(row).not.toHaveTextContent(project.name);
  expect(row).toHaveTextContent(project.id);
  expect(screen.getByLabelText('Record ID')).toHaveValue(project.id);
  fireEvent.click(screen.getByText('Clear filter'));
  expect(chooser).toHaveFocus();
  expect(screen.queryByText('Older changes')).toBeNull();
  expect(screen.getByLabelText('Record ID')).toHaveValue('');
  fireEvent.click(screen.getByText('View changes'));
  expect(await screen.findByText('No changes recorded.')).toBeVisible();
  expect(request.mock.calls[1]?.[0]).toBe('/api/dal/audit');
}, 20_000);

it('labels sign-ins and session endings without losing the original session events', async () => {
  vi.stubEnv('NEXT_PUBLIC_AUTH_ENABLED', 'true');
  useStore.setState({ viewerRole: 'director' });
  const session = { at: 1800000000000, name: 'Kai', actor: 'user1', entity: 'session', fields: '', recordId: 'session42' };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
    entries: [{ ...session, action: 'delete', id: 4 }, { ...session, action: 'create', id: 3 }], next: null,
  })));
  render(<EnterprisePage />);
  fireEvent.click(screen.getByText('View changes'));
  const start = (await screen.findByText('Signed in')).closest('li');
  expect(start).toHaveTextContent('Kai (user1)');
  expect(start).toHaveTextContent('create · session · session42');
  expect(screen.getByText('Session ended').closest('li')).toHaveTextContent('delete · session · session42');
  expect(screen.getByText('2 events')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Hide changes' }));
  expect(screen.queryByText('Signed in')).toBeNull();
  expect(screen.getByRole('button', { name: 'View changes' })).toHaveFocus();
});

it('drops the displayed events when a director cannot refresh, and leaves the filter ready to retry', async () => {
  vi.stubEnv('NEXT_PUBLIC_AUTH_ENABLED', 'true');
  useStore.setState({ viewerRole: 'director' });
  const entry = {
    id: 5, at: 1800000000000, name: null, actor: 'directory', entity: 'user',
    action: 'update', fields: 'role', recordId: 'member1',
  };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ entries: [entry], next: null }))
    .mockResolvedValueOnce(new Response(null, { status: 403 })));
  render(<EnterprisePage />);
  fireEvent.change(screen.getByLabelText('Record ID'), { target: { value: entry.recordId } });
  fireEvent.click(screen.getByText('View changes'));
  const summary = (await screen.findByText('User updated')).closest('summary');
  expect(summary).toHaveTextContent('directory');
  expect(summary).toHaveTextContent('role');
  fireEvent.click(screen.getByText('Latest changes'));
  expect(await screen.findByRole('alert')).toHaveTextContent(/Could not load/);
  expect(screen.queryByText('User updated')).toBeNull();
  expect(screen.getByLabelText('Record ID')).toHaveValue(entry.recordId);
  expect(screen.getByText('View changes')).toBeEnabled();
});

it('opens a saved launch reference first, keeps unanswered projects blank and links back to financials', () => {
  const [first, second] = MATERIALS_SET.projects;
  const launchReference = { answers: { productType: '3' }, launch: 0.651, survival: 0.4751, at: '2026-12-30T12:00:00.000Z', version: '2026-model' };
  const saved = { ...second!, financials: { ...second!.financials, launchReference } };
  useStore.setState({ prismProjects: [first!, saved] });
  render(<EnterprisePage />);
  const section = screen.getByRole('region', { name: 'Launch odds' });
  for (const text of ['1 of 2', '65%', '48%', '2026-model', 'ECV']) expect(section).toHaveTextContent(text);
  expect(screen.getByRole('link', { name: 'Open financials' })).toHaveAttribute('href', `/pipeline/${saved.id}/financials`);
  expect(screen.getByRole('link', { name: 'How accurate is this?' })).toHaveAttribute('href', '/methodology/launch-odds');
  fireEvent.change(screen.getByLabelText('Product name'), { target: { value: first!.id } });
  expect(section).not.toHaveTextContent('65%');
  expect(within(section).getByRole('heading', { name: first!.name })).toBeVisible();
  expect(section).toHaveTextContent('Names like this one');
  act(() => useStore.setState({ loadFailures: ['projects'] }));
  expect(screen.queryByRole('region', { name: 'Launch odds' })).toBeNull();
});
