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

it('finds disagreements beyond the first page and saves all choices when the list is filtered', async () => {
  const user = userEvent.setup();
  render(<main><MigrationWorkbench /></main>);
  const rows = Array.from({ length: 21 }, (_, index) => `Project ${index + 1},${index + 1}000`);
  const file = new File([['Project,Development cost', ...rows, 'Project 21,34000'].join('\n')], 'forecast.csv');
  await user.upload(screen.getByLabelText('Project files'), file);
  const search = await screen.findByRole('searchbox', { name: 'Search inputs and sources' });
  const submit = screen.getByRole('button', { name: 'Review changes' });
  expect(submit).toBeDisabled();
  expect(screen.getByText('1–20 of 21 projects')).toBeVisible();
  expect(screen.queryByText('Project 21')).not.toBeInTheDocument();

  await user.type(search, 'B23');
  expect(screen.getByText('Project 21')).toBeVisible();
  expect(screen.getByRole('radio', { name: '$21,000' })).toBeVisible();
  await user.clear(search);
  await user.type(search, 'absent');
  expect(screen.getByText('No matching inputs.')).toBeVisible();
  expect(submit).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Find conflict' }));
  expect(search).toHaveValue('');
  expect(screen.getByRole('radio', { name: '$21,000' })).toHaveFocus();
  await user.click(screen.getByRole('radio', { name: '$34,000' }));
  await user.click(screen.getByRole('button', { name: 'Previous projects' }));
  await user.click(screen.getByRole('button', { name: 'Disagreements 1' }));
  expect(screen.getByRole('radio', { name: '$34,000' })).toBeChecked();
  expect(screen.getByRole('status')).toHaveTextContent('21 inputs selected');
  await user.click(submit);
  const preview = await screen.findByRole('alertdialog');
  expect(preview).toHaveTextContent('21 projects to add');
  expect(preview).toHaveTextContent('$34,000');
  expect(preview).toHaveTextContent('New project: Project 1');
}, 20000);

it('separates source omissions, blanks and manual skips and keeps both options when a source matches', async () => {
  const user = userEvent.setup();
  render(<main><MigrationWorkbench /></main>);
  const sheet = new File(['Name,Development cost,Launch cost,ECV\nSeafoam,18000,,43000\nDune,31000,,22500'], 'estimate.csv');
  const minutes = new File(['Project: Dune\nDevelopment cost: 26000\nLaunch cost: 0'], 'notes.txt');
  await user.upload(screen.getByLabelText('Project files'), [sheet, minutes]);
  const search = await screen.findByRole('searchbox', { name: 'Search inputs and sources' });
  await user.click(screen.getByText('Blank inputs (1)'));
  expect(screen.getByRole('button', { name: 'estimate.csv · C2' })).toBeVisible();
  await user.click(screen.getByText('Left out (2)'));
  await user.type(search, 'dune');
  expect(screen.queryByText('Blank inputs (1)')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'estimate.csv · D3' })).toBeVisible();
  expect(screen.queryByText(/43000/)).not.toBeInTheDocument();
  await user.clear(search);
  await user.type(search, 'notes.txt');
  await user.click(screen.getByRole('radio', { name: 'Skip this field' }));
  expect(screen.getByRole('status')).toHaveTextContent('2 inputs selected');
  await user.click(screen.getByRole('button', { name: 'Skipped inputs 1' }));
  expect(screen.getByRole('radio', { name: '$31,000' })).toBeVisible();
  expect(screen.getByRole('radio', { name: '$26,000' })).toBeVisible();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  await user.click(screen.getByRole('radio', { name: '$26,000' }));
  expect(screen.getByRole('radio', { name: '$26,000' })).toHaveFocus();
  expect(screen.getByRole('status')).toHaveTextContent('3 inputs selected');
  expect((await axe(document.body)).violations).toEqual([]);
}, 20000);

it('lists every incomplete payoff after checking the batch and jumps to the requested choice', async () => {
  const user = userEvent.setup();
  render(<main><MigrationWorkbench /></main>);
  const sheet = new File(['Project,Stage,Payoff PV\nSeafoam,development,650000\nDune,development,820000'], 'budget.csv');
  await user.upload(screen.getByLabelText('Project files'), sheet);
  await user.type(await screen.findByRole('searchbox', { name: 'Search inputs and sources' }), 'seafoam');
  await user.click(screen.getByRole('button', { name: 'Review changes' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(/Seafoam.*Pd.*Pc/);
  expect(alert).toHaveTextContent(/Dune.*Pd.*Pc/);
  await user.click(within(alert).getByRole('button', { name: 'Review payoff for Dune' }));
  const payoff = screen.getAllByRole('checkbox', { name: 'Include Payoff PV' }).find((box) => box === document.activeElement);
  expect(payoff).toHaveAccessibleDescription(/820,000/);
  expect(useStore.getState().prismProjects).toEqual([]);
});

it('searches saved projects by source and loads excerpts only when opened', async () => {
  const user = userEvent.setup();
  const batch = await readGateFiles([
    new File(['Project,Development cost\nSeafoam,2200\nDune,8500'], 'projects.csv'),
    new File(['Project: Dune\nDevelopment cost: 8500'], 'review.txt'),
  ]);
  const request = await migrationRequest(reviewedRows(batch, new Map()));
  if (!('added' in request)) throw new Error('Missing preview');
  useStore.setState({ viewerRole: 'viewer', prismProjects: [...request.added] });
  render(<main><MigrationWorkbench /></main>);
  expect(screen.queryByText('review.txt · Line 2')).not.toBeInTheDocument();
  const search = screen.getByRole('searchbox', { name: 'Search imported sources' });
  await user.type(search, 'review.txt');
  expect(screen.queryByText('Seafoam')).not.toBeInTheDocument();
  await user.click(screen.getByText('Dune'));
  expect(await screen.findByText('review.txt · Line 2')).toBeVisible();
  expect(screen.getByText('projects.csv · B3')).toBeVisible();
  await user.clear(search);
  expect(screen.getByText('Seafoam')).toBeVisible();
});

it('filters changed fields without hiding their competing sources and reflects corrections', async () => {
  const user = userEvent.setup();
  const batch = await readGateFiles([
    new File(['Project,Development cost,Launch cost,Pc\nDune,5000,100,60%\nSeafoam,8500,150,50%'], 'projects.csv'),
    new File(['Project: Dune\nDevelopment cost: 6500'], 'notes.txt'),
  ]);
  const request = await migrationRequest(reviewedRows(batch, new Map([[batch.projects[0]!.fields[0]!, '5000']])));
  if (!('added' in request)) throw new Error('Missing preview');
  const [dune, seafoam] = request.added;
  const edited = { ...dune!, financials: { ...dune!.financials, devCost: 6500, commercializationCost: 0 } };
  useStore.setState({ viewerRole: 'viewer', prismProjects: [edited, seafoam!] });
  render(<main><MigrationWorkbench /></main>);
  const toggle = screen.getByRole('button', { name: 'Changed fields only' });
  await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByText('Seafoam')).not.toBeInTheDocument();
  await user.click(screen.getByText('Dune'));
  expect(await screen.findByText('Changed')).toBeVisible();
  expect(screen.getByText('Now blank')).toBeVisible();
  expect(screen.getByText('Current $6,500')).toBeVisible();
  expect(screen.getByText('Selected at import').closest('li')).toHaveTextContent('$5,000');
  expect(screen.getByText('Not selected').closest('li')).toHaveTextContent('notes.txt · Line 2');
  expect(screen.queryByText('Probability of commercial success')).not.toBeInTheDocument();
  expect((await axe(document.body)).violations).toEqual([]);
  const search = screen.getByRole('searchbox', { name: 'Search imported sources' });
  await user.type(search, 'Pc');
  expect(screen.queryByText('Dune')).not.toBeInTheDocument();
  await user.clear(search);
  await act(async () => useStore.setState({ prismProjects: [...request.added] }));
  expect(screen.queryByText('Dune')).not.toBeInTheDocument();
  await user.click(toggle);
  expect(screen.getByText('Dune')).toBeVisible();
  expect(screen.getByText('Seafoam')).toBeVisible();
});
