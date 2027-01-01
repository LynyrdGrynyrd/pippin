import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { gateSnapshot } from '@/modules/gates/model';
import { useStore } from '@/composition/store';
import { todayIso } from '@/shared/lib/format-utils';
import { StoredPortfolioReview } from '@/composition/data/ui/StoredPortfolioReview';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('meeting=1') }));

beforeEach(() => {
  useStore.setState({ isHydrated: true, isGateReviewsHydrated: true, loadFailures: [],
    prismProjects: MATERIALS_SET.projects, prismPortfolio: MATERIALS_SET.portfolio,
    gateReviews: MATERIALS_SET.gateReviews, scorecards: MATERIALS_SET.scorecards, viewerRole: null });
});
afterEach(() => {
  cleanup();
  useStore.setState(useStore.getInitialState());
});

it('runs the flagged agenda in review order, with the gate ask and evidence, but no viewer writes', async () => {
  const user = userEvent.setup();
  const { container } = render(<StoredPortfolioReview />);
  const agenda = screen.getByRole('navigation', { name: 'Meeting agenda' });
  expect(within(agenda).getAllByRole('button')[0]).toHaveTextContent('Chemically Recycled PE Film Grade');
  expect(screen.getByRole('link', { name: 'Gate sheet' })).toHaveAttribute('href', '/pipeline/proj-chem-recycled-pe/one-pager');
  expect(screen.getByText('Funding request')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Record decision' })).toBeEnabled();
  expect(await axe(container)).toHaveNoViolations();
  await user.click(screen.getByRole('button', { name: 'Next project' }));
  expect(screen.getByRole('heading', { name: 'Strain-Indicating Pigment System' })).toBeVisible();
  act(() => useStore.setState({ viewerRole: 'viewer' }));
  expect(screen.queryByRole('button', { name: 'Record decision' })).toBeNull();
  await user.click(within(agenda).getByRole('button', { name: /Laser-Marking/ }));
  expect(screen.getByText(/Kenji Watanabe.*8 h short/)).toBeVisible();
}, 20000);

it('compares removing multiple projects without changing a stored project, booking or review', async () => {
  const user = userEvent.setup();
  const before = useStore.getState();
  const { container } = render(<StoredPortfolioReview />);
  await user.click(screen.getByRole('tab', { name: 'What if' }));
  const result = screen.getByRole('region', { name: 'Without selection' });
  expect(result).toHaveTextContent('9 open projects');
  await user.click(screen.getByRole('checkbox', { name: /Laser-Marking/ }));
  await user.click(screen.getByRole('checkbox', { name: /Halogen-Free/ }));
  expect(result).toHaveTextContent('7 open projects');
  expect(result).toHaveTextContent('0 staffing clashes');
  expect(await axe(container)).toHaveNoViolations();
  await user.click(screen.getByRole('tab', { name: 'Agenda' }));
  await user.click(screen.getByRole('tab', { name: 'What if' }));
  expect(screen.getByRole('checkbox', { name: /Laser-Marking/ })).toBeChecked();
  await user.click(screen.getByRole('button', { name: 'Clear selection' }));
  expect(screen.getByRole('region', { name: 'Without selection' })).toHaveTextContent('9 open projects');
  expect(useStore.getState().prismProjects).toBe(before.prismProjects);
  expect(useStore.getState().prismPortfolio).toBe(before.prismPortfolio);
  expect(useStore.getState().gateReviews).toBe(before.gateReviews);
}, 20000);

it('recalls recorded decisions with their original rationale, next date and owner, even after a rename', async () => {
  const user = userEvent.setup();
  const project = MATERIALS_SET.projects[0]!;
  const review = { ...MATERIALS_SET.gateReviews[0]!, id: 'review-1', projectId: project.id, decision: 'conditional-go' as const,
    snapshot: gateSnapshot({ ...project, name: 'Name at the meeting' }, new Date().toISOString()),
    reviewDate: todayIso(), rationale: 'Waiting for the trial', decidedBy: 'Finance board',
    conditions: [{ id: 'trial', owner: 'Alex', text: 'Verify the resin', dueDate: '2028-03-04' }] };
  useStore.setState({ gateReviews: [review] });
  const { container } = render(<StoredPortfolioReview />);
  await user.click(screen.getByRole('tab', { name: 'Decisions' }));
  const log = screen.getByRole('region', { name: 'Decision minutes' });
  for (const text of ['Name at the meeting', 'Conditional Go', 'Waiting for the trial', 'Finance board', 'Alex', 'Verify the resin', 'Mar 4, 2028']) expect(log).toHaveTextContent(text);
  expect(within(log).getByRole('link')).toHaveAttribute('href', '/pipeline/' + project.id + '/one-pager?review=review-1');
  expect(await axe(container)).toHaveNoViolations();
  act(() => useStore.setState({ gateReviews: [] }));
  expect(log).not.toHaveTextContent('Waiting for the trial');
}, 20000);

it('withholds the meeting for a partial read and can still open the minutes with no eligible projects', async () => {
  useStore.setState({ loadFailures: ['gateReviews'] });
  render(<StoredPortfolioReview />);
  expect(screen.queryByRole('tab', { name: 'Agenda' })).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent(/unavailable/);
  act(() => useStore.setState({ loadFailures: [], prismProjects: [] }));
  expect(screen.getByText('No projects awaiting a gate')).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Decisions' })).toBeEnabled();
});

it('keeps a decision made elsewhere in its place and reopens the brief on undo', () => {
  render(<StoredPortfolioReview />);
  const agenda = screen.getByRole('navigation', { name: 'Meeting agenda' });
  const recorded = { ...MATERIALS_SET.gateReviews[0]!, id: 'new-gate', projectId: 'proj-chem-recycled-pe',
    gateNumber: 4, createdAt: '2099-02-10T13:00:00Z', rationale: 'Bench sample requested' };
  act(() => useStore.setState({ gateReviews: [...MATERIALS_SET.gateReviews, recorded] }));
  expect(within(agenda).getAllByRole('button')[0]).toHaveAttribute('aria-current', 'step');
  expect(screen.getByText('Bench sample requested')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Record decision' })).toBeNull();
  act(() => useStore.setState({ gateReviews: MATERIALS_SET.gateReviews }));
  expect(screen.getByRole('button', { name: 'Record decision' })).toBeEnabled();
});

it('shows missing staffing inputs separately from zero staffing clashes', async () => {
  const user = userEvent.setup();
  useStore.setState({ prismPortfolio: null });
  render(<StoredPortfolioReview />);
  await user.click(screen.getByRole('tab', { name: 'What if' }));
  expect(screen.getByRole('region', { name: 'Without selection' })).toHaveTextContent('No staffing assignments');
});

it('keeps the reopening test visible for a future Hold without a dashboard signal', () => {
  const project = { ...MATERIALS_SET.projects.find((p) => p.id === 'proj-hffr-pa6')!, status: 'on-hold' as const };
  const review = { ...MATERIALS_SET.gateReviews[0]!, projectId: project.id, gateNumber: 5, decision: 'hold' as const,
    after: { status: project.status, gateNumber: 5, stage: project.stage,
      hold: { owner: 'Casey', reviewBy: '2099-01-01', reopenWhen: 'Orders reach 100 units' } } };
  useStore.setState({ prismProjects: [project], gateReviews: [review] });
  render(<StoredPortfolioReview />);
  expect(screen.getByText(/Casey.*Orders reach 100 units/)).toBeVisible();
});

it('filters open actions across decision dates and keeps the source sheet and current owner visible', async () => {
  const user = userEvent.setup();
  useStore.setState({ viewerRole: 'viewer' });
  const { container } = render(<StoredPortfolioReview />);
  await user.click(screen.getByRole('tab', { name: 'Actions' }));
  const actions = screen.getByRole('region', { name: 'Open gate actions' });
  expect(actions).toHaveTextContent('Plant trial at flexible-packaging converter');
  expect(actions).toHaveTextContent('Strain-Indicating Pigment System');
  const filter = within(actions).getByRole('searchbox');
  await user.type(filter, 'Priya');
  expect(actions).not.toHaveTextContent('Strain-Indicating Pigment System');
  expect(within(actions).getByRole('link', { name: /Recorded gate sheet/ })).toHaveAttribute('href', '/pipeline/proj-chem-recycled-pe/one-pager?review=gd-cpe-g3');
  expect(screen.getByRole('button', { name: 'Print actions' })).toBeEnabled();
  expect(await axe(container)).toHaveNoViolations();
  await user.type(filter, '???');
  expect(screen.getByRole('button', { name: 'Export actions to CSV' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Clear filters' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Action deadline' }), 'No date');
  expect(actions).toHaveTextContent('Strain-Indicating Pigment System');
  expect(actions).not.toHaveTextContent('Priya');
  act(() => useStore.setState({ gateReviews: [] }));
  expect(actions).toHaveTextContent('No open gate actions');
}, 20000);
