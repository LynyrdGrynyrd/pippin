import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { useStore } from '@/composition/store';
import { downloadCsv } from '@/shared/lib/download-csv';
import { AuditHistory } from '../audit-history';

vi.mock('@/shared/lib/download-csv', () => ({ downloadCsv: vi.fn() }));

const entry = {
  id: 25, at: Date.parse('2026-08-05T00:04:03Z'), actor: 'director1', name: 'Ada',
  entity: 'projects', action: 'update', fields: 'lead,version', recordId: 'film',
};
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  useStore.setState({ viewerRole: 'director', loadFailures: [] });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  useStore.setState(useStore.getInitialState());
});

it('retains the search across older pages and refresh, clears stale results on edit and resets all filters', async () => {
  const request = vi.fn().mockImplementation(() => Response.json({ entries: [entry], next: 25 }));
  vi.stubGlobal('fetch', request);
  const { container } = render(<AuditHistory />);
  change('Record ID', entry.recordId);
  change('Event', 'update');
  change('From (UTC)', '2026-08-01');
  change('Through (UTC)', '2026-08-05');
  fireEvent.click(screen.getByText('View changes'));
  fireEvent.click(await screen.findByText('Project updated'));
  fireEvent.click(screen.getByText('Filter by actor'));
  expect(screen.getByLabelText('Actor ID')).toHaveValue(entry.actor);
  expect(screen.queryByText('Project updated')).toBeNull();
  fireEvent.click(screen.getByText('View changes'));
  fireEvent.click(await screen.findByText('Older changes'));
  expect(await screen.findByText('1 earlier event')).toBeVisible();
  fireEvent.click(screen.getByText('Latest changes'));
  expect(await screen.findByText('1 event')).toBeVisible();
  const filters = { record: 'film', actor: 'director1', event: 'update', from: '2026-08-01', through: '2026-08-05' };
  const params = (i: number) => Object.fromEntries(new URL(request.mock.calls[i]![0], 'http://localhost').searchParams);
  expect(params(1)).toEqual(filters);
  expect(params(2)).toEqual({ ...filters, before: '25' });
  expect(params(3)).toEqual(filters);
  expect(await axe(container)).toHaveNoViolations();
  change('Through (UTC)', '2026-08-06');
  expect(screen.queryByText('Export page to CSV')).toBeNull();
  fireEvent.click(screen.getByText('Clear filter'));
  for (const label of ['Actor ID', 'Record ID', 'Event', 'From (UTC)', 'Through (UTC)']) {
    expect(screen.getByLabelText(label)).toHaveValue('');
  }
  fireEvent.click(screen.getByText('View changes'));
  await screen.findByText('1 event');
  expect(request.mock.calls[4]?.[0]).toBe('/api/dal/audit');
}, 20_000);

it('refuses reversed UTC dates or implausible years before reading', () => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  render(<AuditHistory />);
  change('From (UTC)', '0027-08-02');
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a year from 2000 to 2099');
  change('From (UTC)', '2026-08-02');
  change('Through (UTC)', '2026-08-01');
  expect(screen.getByRole('alert')).toHaveTextContent(/on or after/);
  fireEvent.click(screen.getByText('View changes'));
  expect(request).not.toHaveBeenCalled();
});

it('exports the visible page as spreadsheet-safe metadata, without names or values, and never after a failed read', async () => {
  const sample = { ...entry, actor: '  =2+2', recordId: '+A,"7"', value: 'private text' };
  const request = vi.fn().mockResolvedValueOnce(Response.json({ entries: [sample], next: 25 }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  vi.stubGlobal('fetch', request);
  render(<AuditHistory />);
  fireEvent.click(screen.getByText('View changes'));
  const button = await screen.findByText('Export page to CSV');
  fireEvent.click(button);
  expect(request).toHaveBeenCalledOnce();
  expect(downloadCsv).toHaveBeenCalledWith('pippin-audit-page-25-25.csv',
    'Event ID,Time (UTC),Actor ID,Action,Record type,Record ID,Changed fields\r\n' +
    '25,2026-08-05T00:04:03.000Z,\'  =2+2,update,projects,"\'+A,""7""","lead,version"');
  act(() => useStore.setState({ loadFailures: ['projects'] }));
  fireEvent.click(button);
  expect(downloadCsv).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText('Latest changes'));
  await screen.findByText(/Could not load/);
  expect(screen.queryByText('Export page to CSV')).toBeNull();
});
