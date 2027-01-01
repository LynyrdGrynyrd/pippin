import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { useStore } from '@/composition/store';
import { setDAL } from '@/composition/store/dal-provider';
import { reloadSharedData } from '@/composition/store/reload-shared-data';
import * as csv from '@/shared/lib/download-csv';
import { STORAGE_KEYS } from '@/platform/storage/client-storage';
import { localStorageDAL, resetStorageFailuresForTests } from '../../dal-client';
import { parseCsv } from '../../csv-import';
import { deletePreviousData } from '../../previous-data';
import { MigrationWorkbench } from '../../ui/MigrationWorkbench';
import { readGateFiles } from '../gate-files';
import { migrationRequest, reviewedRows } from '../review';

const sheet = (rows: string, name = 'Inputs.csv') => new File([rows], name, { type: 'text/csv' });
const upload = () => screen.getByLabelText('Project files');
const download = () => screen.getByRole('button', { name: 'Download reconciliation CSV' });
const submit = () => screen.getByRole('button', { name: 'Review changes' });
const confirm = () => screen.findByRole('button', { name: 'Add and update' });

beforeEach(async () => {
  window.localStorage.clear();
  resetStorageFailuresForTests();
  deletePreviousData();
  setDAL(localStorageDAL);
  useStore.setState({ viewerRole: null });
  await reloadSharedData();
});

async function existingProject() {
  const batch = await readGateFiles([sheet('Project,Development cost,Launch cost\nDune,10000,0')]);
  const result = await migrationRequest(reviewedRows(batch, new Map()));
  if (!('added' in result)) throw new Error('Missing preview');
  const project = result.added[0]!;
  await localStorageDAL.projects.create(project);
  await reloadSharedData();
  return project;
}

function reports() {
  const save = vi.spyOn(csv, 'downloadCsv').mockImplementation(() => {});
  onTestFinished(() => save.mockRestore());
  return () => {
    const table = parseCsv(save.mock.calls.at(-1)![1], ',');
    const headers = table.shift()!;
    return table.map((cells) => {
      expect(cells).toHaveLength(headers.length);
      return Object.fromEntries(headers.map((name, i) => [name, cells[i]]));
    });
  };
}

it('reconciles all readings across filters and records the exact approved batch after saving', async () => {
  const user = userEvent.setup();
  const report = reports();
  const project = await existingProject();
  render(<main><MigrationWorkbench /></main>);
  await user.upload(upload(), [
    sheet('Name,Development cost,Launch cost,Pc,ECV,Lead\nDune,11000,,,=B2,@Amir\nBay,12000,0,50%,777,Alex'),
    new File(['Project: dune\nDevelopment cost: 12500\nPc: 55%'], '+Notes.txt'),
  ]);
  expect(await screen.findByText('Current $10,000')).toBeVisible();
  expect(screen.getByText('1 project needs attention')).toBeVisible();
  await user.click(screen.getByRole('checkbox', { name: 'Include Lead', description: /@Amir/ }));
  await user.type(screen.getByRole('searchbox', { name: 'Search inputs and sources' }), 'Bay');
  await user.click(download());
  const draft = report();
  expect(draft.every((row) => row['Report'] === 'Draft')).toBe(true);
  expect(draft.filter((row) => row['Decision'] === 'Conflict')).toHaveLength(2);
  expect(draft).toContainEqual(expect.objectContaining({ Project: 'Dune', Field: 'development_cost', File: "'+Notes.txt", Location: 'Line 2', Reading: '12500', Before: '10000', Selected: '' }));
  expect(draft).toContainEqual(expect.objectContaining({ Location: 'C2', Decision: 'Blank', Before: '0', Selected: '' }));
  expect(draft).toContainEqual(expect.objectContaining({ Location: 'D2', Decision: 'Blank', Before: '', Selected: '0.55' }));
  expect(draft).toContainEqual(expect.objectContaining({ Location: 'E2', Decision: 'Left out', 'Source text': "'=B2" }));
  expect(draft).toContainEqual(expect.objectContaining({ Location: 'F2', Decision: 'Skipped', 'Source text': "'@Amir" }));
  expect(draft).toContainEqual(expect.objectContaining({ Location: 'D3', Selected: '0.5' }));
  expect(draft).toContainEqual(expect.objectContaining({ Measure: 'Unresolved conflicts', Count: '1' }));
  await user.click(screen.getByRole('button', { name: 'Find conflict' }));
  await user.click(screen.getByRole('radio', { name: '$12,500' }));
  await user.click(submit());
  expect(screen.queryByRole('heading', { name: 'Import complete' })).toBeNull();
  await user.click(await confirm());
  const receipt = await screen.findByRole('region', { name: 'Import complete' });
  expect(receipt).toHaveTextContent('1 project updated, 1 added');
  expect(within(receipt).getByRole('link', { name: 'Open Dune' })).toHaveAttribute('href', '/pipeline/' + project.id);
  expect((await axe(document.body)).violations).toEqual([]);
  await user.click(download());
  const saved = report();
  expect(saved.every((row) => row['Report'] === 'Saved')).toBe(true);
  expect(saved).toContainEqual(expect.objectContaining({ Location: 'B2', Decision: 'Not selected', Before: '10000', Selected: '12500', After: '12500', Result: 'Updated' }));
  expect(saved).toContainEqual(expect.objectContaining({ Location: 'Line 2', Decision: 'Selected', Before: '10000', After: '12500' }));
  expect(saved).toContainEqual(expect.objectContaining({ Location: 'B3', Result: 'Added', Before: '', After: '12000' }));
  expect(saved).toContainEqual(expect.objectContaining({ Location: 'F2', Decision: 'Skipped', After: '' }));
  expect(saved).toContainEqual(expect.objectContaining({ Measure: 'Unresolved conflicts', Count: '0' }));
  act(() => useStore.setState({ prismProjects: [project] }));
  expect(within(receipt).queryByRole('link', { name: 'Open Bay' })).toBeNull();
  expect(receipt).toHaveTextContent('Portfolio changed since import');
}, 20000);

it('retains choices and shows no receipt for a stale all-or-none save', async () => {
  const user = userEvent.setup();
  const project = await existingProject();
  render(<main><MigrationWorkbench /></main>);
  await user.upload(upload(), sheet('Name,Development cost\nDune,11000\nDune,12000\nBay,8000'));
  await user.click(await screen.findByRole('radio', { name: '$12,000' }));
  await user.click(submit());
  const button = await confirm();
  window.localStorage.setItem(STORAGE_KEYS.projects, JSON.stringify([{ ...project, sponsor: 'Updated elsewhere', updatedAt: '2031-05-06T00:00:00.000Z' }]));
  await user.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Save could not be confirmed');
  expect(screen.queryByRole('heading', { name: 'Import complete' })).toBeNull();
  expect(screen.getByRole('radio', { name: '$12,000' })).toBeChecked();
  expect(useStore.getState().prismProjects).toMatchObject([{ sponsor: 'Updated elsewhere', financials: { devCost: 10000 } }]);
  await user.click(submit());
  await user.click(await confirm());
  await waitFor(() => expect(useStore.getState().prismProjects).toHaveLength(2));
  expect(await screen.findByRole('region', { name: 'Import complete' })).toBeVisible();
});

it('keeps a report available for blank-only and unsupported rows without manufacturing projects', async () => {
  const user = userEvent.setup();
  const report = reports();
  render(<MigrationWorkbench />);
  await user.upload(upload(), sheet('Name,Development cost,ECV\nDune,,\nReef,,300'));
  await screen.findByRole('button', { name: 'Review changes' });
  expect(submit()).toBeDisabled();
  await user.click(download());
  expect(report()).toContainEqual(expect.objectContaining({ Project: 'Dune', Decision: 'Blank', Location: 'B2' }));
  expect(report()).toContainEqual(expect.objectContaining({ Project: 'Reef', Decision: 'Left out', Location: 'C3' }));
  expect(useStore.getState().prismProjects).toEqual([]);
});

it('prevents a partial portfolio from being treated as a list of new projects', async () => {
  const user = userEvent.setup();
  render(<MigrationWorkbench />);
  await user.upload(upload(), sheet('Name,Development cost\nReef,12500'));
  await screen.findByRole('button', { name: 'Review changes' });
  act(() => useStore.setState({ loadFailures: ['projects'] }));
  expect(download()).toBeDisabled();
  expect(submit()).toBeDisabled();
  expect(screen.queryByText('New project')).toBeNull();
});

it('shows stored values for a named row with no readings and never invents a comparison for duplicate names', async () => {
  const user = userEvent.setup();
  const report = reports();
  const project = await existingProject();
  render(<MigrationWorkbench />);
  await user.upload(upload(), sheet('Name,Development cost,Launch cost\nDune,,'));
  await screen.findByRole('button', { name: 'Download reconciliation CSV' });
  await user.click(download());
  expect(report()).toContainEqual(expect.objectContaining({ Project: 'Dune', Decision: 'Blank', Before: '10000', Result: 'Excluded' }));
  act(() => useStore.setState({ prismProjects: [project, { ...project, id: 'duplicate' }] }));
  await user.upload(upload(), sheet('Name,Development cost\nDune,13000'));
  expect(await screen.findByText('Rename duplicate projects or skip their inputs')).toBeVisible();
  await user.click(download());
  expect(report()).toContainEqual(expect.objectContaining({ Project: 'Dune', Match: 'Duplicate name', Before: '', Selected: '13000' }));
});

it('keeps blocking issues on other projects visible as one payoff is skipped', async () => {
  const user = userEvent.setup();
  render(<MigrationWorkbench />);
  await user.upload(upload(), sheet('Name,Stage,Payoff PV\nDune,development,10000\nBay,development,20000'));
  await user.click(await screen.findByRole('button', { name: 'Review changes' }));
  const alert = await screen.findByRole('alert');
  await user.click(within(alert).getByRole('button', { name: 'Review payoff for Dune' }));
  await user.keyboard(' ');
  expect(screen.getByRole('status')).toHaveTextContent('1 project needs attention');
  expect(screen.getByRole('button', { name: 'Review payoff for Bay' })).toBeVisible();
});
