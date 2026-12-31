import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { localStorageDAL, resetStorageFailuresForTests } from '@/composition/data/dal-client';
import { resetDALForTests, setDAL } from '@/composition/store/dal-provider';
import { useStore } from '@/composition/store';
import { CapacityPlanner } from '../CapacityPlanner';

vi.mock('next/link', () => ({ default: 'a' }));

const { portfolio, projects } = MATERIALS_SET;
const readPlan = () => useStore.getState().portfolioSettings.capacityPlan;

describe('CapacityPlanner', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    resetStorageFailuresForTests();
    setDAL(localStorageDAL);
    useStore.setState({ isHydrated: true, loadFailures: [], viewerRole: null, prismProjects: projects });
    await localStorageDAL.portfolio.upsert(portfolio);
    await useStore.getState().loadPortfolio();
  });
  afterEach(() => {
    resetDALForTests();
    useStore.setState(useStore.getInitialState());
  });

  it('shows who is short and why, then persists a change to the assignment', async () => {
    const user = userEvent.setup();
    const { container } = render(<CapacityPlanner />);
    const alert = within(screen.getByRole('region', { name: 'Staffing clashes' }));
    expect(alert.getByText('8 h short')).toBeVisible();
    expect(alert.getByText(/Kenji Watanabe/)).toBeVisible();
    expect(alert.getByText(/Halogen-Free Flame-Retardant PA6/)).toBeVisible();
    expect(alert.getByText(/Laser-Marking Additive/)).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: /Edit assignment for Kenji Watanabe on Laser/ }));
    const dialog = within(await screen.findByRole('dialog'));
    const hours = dialog.getByLabelText('Hours per week');
    await user.clear(hours);
    await user.type(hours, '8');
    await user.click(dialog.getByRole('button', { name: 'Save assignment' }));
    expect(await screen.findByText('No staffing clashes')).toBeVisible();
    const stored = await localStorageDAL.portfolio.get();
    expect(stored?.settings.capacityPlan?.assignments.find((work) => work.id === 'mark-test')?.hours).toBe(8);
  });

  it('keeps read-only team members out of both editors and refuses writes in the store', async () => {
    useStore.setState({ viewerRole: 'evaluator' });
    render(<CapacityPlanner />);
    expect(screen.getByText('8 h short')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Assign work|Add person|Edit/ })).toBeNull();
    await expect(useStore.getState().saveCapacityPlan({ people: [], assignments: [] }, useStore.getState().prismPortfolio)).resolves.toBe(false);
    expect(readPlan()).toEqual(portfolio.settings.capacityPlan);
  });

  it('books a new person, checks the hours, then releases the assignment', async () => {
    const user = userEvent.setup();
    render(<CapacityPlanner />);
    await user.click(screen.getByRole('button', { name: 'Add person' }));
    const person = within(await screen.findByRole('dialog'));
    await user.type(person.getByLabelText('Name'), 'Ari North');
    await user.type(person.getByLabelText('Available hours per week'), '10');
    await user.click(person.getByRole('button', { name: 'Save person' }));
    expect(await screen.findByText('Ari North')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Assign work' }));
    const work = within(await screen.findByRole('dialog'));
    await user.selectOptions(work.getByLabelText('Person'), work.getByRole('option', { name: /Ari North/ }));
    await user.selectOptions(work.getByLabelText('Project'), 'proj-hffr-pa6');
    fireEvent.change(work.getByLabelText('First Monday'), { target: { value: '2027-01-11' } });
    await user.type(work.getByLabelText('Hours per week'), '14');
    await user.click(work.getByRole('button', { name: 'Save assignment' }));
    await user.click(await screen.findByRole('button', { name: 'Next clash' }));
    expect(screen.getByText('4 h short')).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Edit assignment for Ari North/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove assignment' }));
    expect(screen.queryByRole('button', { name: /Edit assignment for Ari North/ })).toBeNull();
    expect((await localStorageDAL.portfolio.get())?.settings.capacityPlan?.assignments).toEqual(portfolio.settings.capacityPlan?.assignments);
  });

  it('withholds an incomplete plan and blocks writes based on missing or stale data', async () => {
    const empty = { people: [], assignments: [] };
    const base = useStore.getState().prismPortfolio;
    await useStore.getState().setGridlockThreshold(15);
    await expect(useStore.getState().saveCapacityPlan(empty, base)).resolves.toBe(false);
    useStore.setState({ loadFailures: ['projects'] });
    render(<CapacityPlanner />);
    expect(screen.getByRole('alert')).toBeVisible();
    expect(screen.queryByText('No staffing clashes')).toBeNull();
    await expect(useStore.getState().saveCapacityPlan(empty, useStore.getState().prismPortfolio)).resolves.toBe(false);
    expect(readPlan()).toEqual(portfolio.settings.capacityPlan);
  });
});
