import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { useStore } from '@/composition/store';
import { setDAL } from '@/composition/store/dal-provider';
import { reloadSharedData } from '@/composition/store/reload-shared-data';
import { localStorageDAL, resetStorageFailuresForTests } from '../../dal-client';
import { deletePreviousData } from '../../previous-data';
import { MigrationWorkbench } from '../../ui/MigrationWorkbench';
import { readGateFiles } from '../gate-files';
import { migrationRequest, reviewedRows } from '../review';

beforeEach(async () => {
  window.localStorage.clear();
  resetStorageFailuresForTests();
  deletePreviousData();
  setDAL(localStorageDAL);
  useStore.setState({ viewerRole: null });
  await reloadSharedData();
});

it('requires an explicit choice, shows the original source, and keeps both answers through the DAL', async () => {
  const user = userEvent.setup();
  render(<main><MigrationWorkbench /></main>);
  await user.click(screen.getByText('Try fictional files'));
  const apply = await screen.findByText('Review changes');
  expect(apply).toBeDisabled();
  expect(screen.getByLabelText('$160,000')).not.toBeChecked();
  await user.click(screen.getByText(/Minutes.txt · Line 2/));
  expect(screen.getByRole('dialog')).toHaveTextContent('$180,000');
  await user.keyboard('{Escape}');
  await user.click(screen.getByLabelText('$180,000'));
  await user.click(apply);
  const preview = await screen.findByRole('alertdialog');
  expect(useStore.getState().prismProjects).toEqual([]);
  await user.click(within(preview).getByRole('button', { name: 'Add and update' }));
  await waitFor(() => expect(useStore.getState().prismProjects).toHaveLength(1));
  await act(() => reloadSharedData());
  const [project] = useStore.getState().prismProjects;
  expect(project!.financials.devCost).toBe(180000);
  expect(project!.financials.importEvidence?.filter(({ field }) => field === 'development_cost')).toMatchObject([
    { selected: false, value: '160000' }, { selected: true, value: '180000' },
  ]);
  expect(screen.getByRole('heading', { name: 'Imported sources' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Review inputs' })).not.toBeInTheDocument();
  await user.click(screen.getByText('Harbor Weave'));
  const chosen = screen.getByText('Selected at import').closest('li')!;
  expect(chosen).toHaveTextContent('$180,000');
  expect(chosen).toHaveTextContent('Minutes.txt · Line 2');
  expect(screen.getByText('Not selected').closest('li')).toHaveTextContent('$160,000');
});

it('finds a conflict in a collapsed project and ties each keyboard choice to its source', async () => {
  const user = userEvent.setup();
  render(<MigrationWorkbench />);
  await user.click(screen.getByText('Try fictional files'));
  const find = await screen.findByRole('button', { name: 'Find conflict' });
  await user.click(screen.getByText('Harbor Weave'));
  await user.click(find);
  const first = screen.getByRole('radio', { name: '$160,000' });
  expect(first).toHaveFocus();
  expect(first).toHaveAccessibleDescription('Estimates.csv · C2');
  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('radio', { name: '$180,000' })).toHaveAccessibleDescription('Minutes.txt · Line 2');
  expect(screen.getByRole('status')).toHaveTextContent('8 inputs selected');
  expect(screen.queryByRole('button', { name: 'Find conflict' })).not.toBeInTheDocument();
  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('status')).toHaveTextContent('7 inputs selected');
  expect(screen.getByText('Skipped')).toBeVisible();
  await user.tab();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Review changes' })).toHaveFocus();
});

it('shows the confirmed values in the same units and distinguishes new project defaults from sourced inputs', async () => {
  const user = userEvent.setup();
  render(<main><MigrationWorkbench /></main>);
  await user.click(screen.getByText('Try fictional files'));
  await user.click(await screen.findByRole('radio', { name: '$180,000' }));
  await user.click(screen.getByText('Review changes'));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).not.toHaveTextContent('Reviewed gate files.csv');
  expect(within(dialog).getByRole('row', { name: 'Development cost $180,000' })).toBeInTheDocument();
  expect(within(dialog).getByRole('row', { name: 'Probability of development 85%' })).toBeInTheDocument();
  expect(within(dialog).getByRole('row', { name: /Gate number.*From stage.*3/ })).toBeInTheDocument();
  expect(within(dialog).getByRole('row', { name: /Status.*Default.*active/ })).toBeInTheDocument();
  expect((await axe(dialog)).violations).toEqual([]);
  await user.click(within(dialog).getByText('Cancel'));
  expect(screen.getByRole('radio', { name: '$180,000' })).toBeChecked();
  expect(useStore.getState().prismProjects).toEqual([]);
});

it('keeps the old and new estimates beside one another for a mixed migration', async () => {
  const user = userEvent.setup();
  const first = await readGateFiles([new File(['Project,Development cost\nSeafoam,120000'], 'old.csv')]);
  const request = await migrationRequest(reviewedRows(first, new Map()));
  if (!('added' in request)) throw new Error('Missing preview');
  await localStorageDAL.projects.create(request.added[0]!);
  render(<main><MigrationWorkbench /></main>);
  const file = new File(['Project,Development cost\nSeafoam,125000\nDune,110000'], 'budget.csv');
  await user.upload(screen.getByLabelText('Project files'), file);
  await user.click(await screen.findByRole('button', { name: 'Review changes' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(within(dialog).getByRole('row', { name: 'Development cost $120,000 $125,000' })).toBeInTheDocument();
  expect(within(dialog).getByRole('row', { name: 'Development cost $110,000' })).toBeInTheDocument();
  expect((await axe(dialog)).violations).toEqual([]);
});

it('keeps source choices and excerpts accessible', async () => {
  const user = userEvent.setup();
  render(<main><MigrationWorkbench /></main>);
  await user.click(screen.getByRole('button', { name: 'Try fictional files' }));
  await screen.findByRole('radiogroup', { name: 'Development cost' });
  expect((await axe(document.body)).violations).toEqual([]);
});

it('shows original portfolio headings before saving through the standard project importer', async () => {
  const user = userEvent.setup();
  render(<main><MigrationWorkbench /></main>);
  const file = new File([
    'Project Name,Current Stage,Current Gate,Pipeline Status,Project Manager Name,Estimated Development Cost (USD)\n' +
    'Dune,Development,Gate 3,Active,Alex Reed,24000',
  ], 'Pipeline.csv', { type: 'text/csv' });
  await user.upload(screen.getByLabelText('Project files'), file);
  expect(await screen.findByText('From Pipeline Status')).toBeVisible();
  expect(screen.getByText('From Estimated Development Cost (USD)')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Review changes' }));
  const preview = await screen.findByRole('alertdialog');
  await user.click(within(preview).getByRole('button', { name: 'Add and update' }));
  await waitFor(() => expect(useStore.getState().prismProjects).toHaveLength(1));
  await act(() => reloadSharedData());
  const [project] = useStore.getState().prismProjects;
  expect(project).toMatchObject({
    name: 'Dune', lead: 'Alex Reed', stage: 'development', gateNumber: 3, status: 'active',
    financials: { devCost: 24000 },
  });
  expect(project!.financials.importEvidence).toContainEqual(expect.objectContaining({
    field: 'gate_number', file: 'Pipeline.csv', label: 'Current Gate', raw: 'Gate 3', value: '3', location: 'C2',
  }));
});

it('keeps the import controls out of view for a viewer', () => {
  useStore.setState({ viewerRole: 'viewer' });
  render(<MigrationWorkbench />);
  expect(screen.queryByRole('button', { name: 'Choose files' })).not.toBeInTheDocument();
});

it('can repeat the same import without rewriting an unchanged project', async () => {
  const batch = await readGateFiles([new File(['Project,Development cost\nSeafoam,120000'], 'plan.csv')]);
  const review = reviewedRows(batch, new Map());
  const first = await migrationRequest(review);
  if (!('added' in first)) throw new Error('Missing preview');
  await localStorageDAL.projects.create(first.added[0]!);
  const repeated = await migrationRequest(review);
  expect(repeated).toMatchObject({ changes: [], added: [], unchanged: 1 });
});

it('leaves an incomplete projected payoff out of ECV until the reviewer has the missing inputs', async () => {
  const batch = await readGateFiles([new File(['Project,Stage,Payoff PV,Development cost\nSeafoam,development,850000,10000'], 'plan.csv')]);
  const result = await migrationRequest(reviewedRows(batch, new Map()));
  expect(result).toMatchObject({ error: expect.stringMatching(/Seafoam.*Pd.*Pc.*Payoff PV/) });
  const payoff = batch.projects[0]!.fields.find(({ field }) => field === 'payoff_pv')!;
  const skipped = await migrationRequest(reviewedRows(batch, new Map([[payoff, '']])));
  if (!('added' in skipped)) throw new Error('Expected preview after skipping the payoff');
  expect(skipped.added[0]!.financials.cashFlows).toEqual([]);
  expect(skipped.added[0]!.financials.ecv).toBeNull();
  expect(skipped.added[0]!.financials.importEvidence?.some((item) => item.field === 'payoff_pv')).toBe(false);
});
