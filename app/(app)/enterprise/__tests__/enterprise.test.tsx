import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { useStore } from '@/composition/store';
import EnterprisePage from '../page';

vi.mock('next/link', () => ({ default: 'a' }));

beforeEach(() => {
  useStore.setState({ isHydrated: true, viewerRole: null, loadFailures: [], prismPortfolio: MATERIALS_SET.portfolio, prismProjects: MATERIALS_SET.projects });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  useStore.setState(useStore.getInitialState());
});

it('distinguishes the synthetic rehearsal from the approvals needed for a company pilot', async () => {
  vi.stubEnv('NEXT_PUBLIC_AUTH_ENABLED', 'false');
  const { container } = render(<EnterprisePage />);
  expect(screen.getByRole('link', { name: 'Plan capacity' })).toHaveAttribute('href', '/capacity');
  expect(screen.getByRole('region', { name: 'Local checks' })).toHaveTextContent(/1,200/);
  expect(screen.getByRole('region', { name: 'Before a company pilot' })).toHaveTextContent('Owner decisions');
  expect(screen.queryByText('View changes')).toBeNull();
  expect(await axe(container)).toHaveNoViolations();
}, 20_000);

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
  expect(await screen.findByText('Kai (user1)')).toBeVisible();
  expect(request.mock.calls[0]?.[0]).toBe('/api/dal/audit?record=sample%2Fa');
  expect(await axe(container)).toHaveNoViolations();
  fireEvent.click(screen.getByText('Older changes'));
  expect(await screen.findByText('create · projects')).toBeVisible();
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
  expect(screen.getByRole('option', { name: project.name })).toHaveValue(project.id);
  fireEvent.change(chooser, { target: { value: project.id } });
  expect(screen.getByLabelText('Record ID')).toHaveValue(project.id);
  fireEvent.click(screen.getByText('View changes'));
  const row = (await screen.findByText('update · projects')).closest('li');
  expect(row).toHaveTextContent(project.name);
  expect(row).toHaveTextContent(project.id);
  expect(request.mock.calls[0]?.[0]).toBe('/api/dal/audit?record=' + project.id);
  expect(await axe(container)).toHaveNoViolations();
  act(() => useStore.setState({ prismProjects: [] }));
  expect(row).not.toHaveTextContent(project.name);
  expect(row).toHaveTextContent(project.id);
  expect(screen.getByLabelText('Record ID')).toHaveValue(project.id);
  fireEvent.click(screen.getByText('Clear filter'));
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
});
