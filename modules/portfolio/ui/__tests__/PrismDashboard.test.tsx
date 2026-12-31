import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { useStore } from '@/composition/store';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { DashboardDate, PrismDashboard } from '../PrismDashboard';

describe('PrismDashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00') });
    useStore.setState({ prismProjects: [], prismIdeas: [], gateReviews: [], isGateReviewsHydrated: true, scorecards: [] });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useStore.setState(useStore.getInitialState());
  });

  it('says what needs a decision: the counts, the gate monitor, the coming reviews and the top risks', () => {
    const risk = { id: 'r1', title: 'Feedstock price spike', category: 'market' as const, likelihood: 'high' as const, impact: 'high' as const, status: 'open' as const, createdAt: '2026-12-01T00:00:00.000Z' };
    useStore.setState({
      prismProjects: [
        makeProject({ id: 'late', name: 'Late', stage: 'development', projectedGateDates: { '4': '2026-11-30' } }),
        makeProject({ id: 'soon', name: 'Soon', stage: 'development', nextGateDate: '2027-01-05', risks: [risk] }),
        makeProject({ id: 'far', name: 'Far', stage: 'development', nextGateDate: '2027-06-01' }),
      ],
    });
    render(<PrismDashboard />);

    expect(screen.getByRole('link', { name: /^Open Projects/ })).toHaveTextContent('3');
    const toReview = screen.getByRole('list', { name: 'Projects to review' });
    expect(within(toReview).getByRole('link', { name: 'Late' })).toBeInTheDocument();
    expect(within(toReview).getByRole('button', { name: 'Record decision for Late' })).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: '1 gate review in the next 30 days' })).toBeInTheDocument();
    const upcoming = within(screen.getByRole('list', { name: 'Upcoming gate reviews' })).getAllByRole('listitem');
    expect(upcoming.map((item) => item.textContent)).toEqual(['SoonGate 4 · Jan 5, 2027']);
    expect(within(screen.getByRole('list', { name: 'Top risks' })).getByText('Feedstock price spike')).toBeInTheDocument();
  });

  it('leaves the mix to the Portfolio page: no chart, no portfolio averages', () => {
    render(<PrismDashboard />);
    expect(screen.queryByRole('figure')).toBeNull();
    for (const title of ['Portfolio Map', 'Stage Funnel', 'Innovation Mix', 'Total Pipeline Value', 'Average Ps (PRISM estimate)']) {
      expect(screen.queryByText(title), title).toBeNull();
    }
  });

  it('says so when nothing needs a decision', () => {
    render(<PrismDashboard />);
    expect(screen.getByRole('heading', { name: 'No project needs a gate review' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No gate reviews in the next 30 days' })).toBeInTheDocument();
    expect(screen.getByText('No open risks.')).toBeInTheDocument();
    expect(screen.queryByText(/Something went wrong/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /meeting/i })).toBeNull();
  });

  it('opens the meeting or an individual gate sheet only with a readable agenda', async () => {
    const late = makeProject({ id: 'late', name: 'Film', lead: 'J. Diaz', stage: 'development', nextGateDate: '2026-11-30' });
    useStore.setState({ prismProjects: [late] });
    const { rerender, container } = render(<PrismDashboard />);
    expect(screen.getByRole('link', { name: 'Start meeting' })).toHaveAttribute('href', '/portfolio/review?meeting=1');
    const sheet = screen.getByRole('link', { name: 'Gate 4 sheet' });
    expect(sheet).toHaveAccessibleDescription('Film');
    expect(sheet).toHaveAttribute('href', '/pipeline/late/one-pager');
    expect(screen.getByText('Lead J. Diaz')).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
    rerender(<PrismDashboard agendaIncomplete />);
    expect(screen.queryByRole('link', { name: /meeting|sheet/i })).toBeNull();
    expect(screen.getByText(/Gate agenda unavailable/)).toBeVisible();
    expect(screen.queryByText(/No gate reviews/)).toBeNull();
  });

  it('gives a viewer the agenda and the evidence without a decision control', () => {
    useStore.setState({ viewerRole: 'viewer', prismProjects: [makeProject({ nextGateDate: '2026-11-30' })] });
    render(<PrismDashboard />);
    expect(screen.getByRole('link', { name: 'Open meeting' })).toHaveAttribute('href', '/portfolio/review?meeting=1');
    expect(screen.getByRole('link', { name: /Gate 4 sheet/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Record decision/ })).toBeNull();
  });

  it('preserves both queues in order while expanding each independently from the keyboard', async () => {
    const user = userEvent.setup();
    const projects = Array.from({ length: 6 }, (_, i) => makeProject({
      id: String(i), name: `Pilot ${i}`, status: 'red-flag', nextGateDate: `2027-01-0${6 - i}`,
    }));
    useStore.setState({ prismProjects: projects });
    render(<PrismDashboard />);
    const flagged = within(screen.getByRole('list', { name: 'Projects to review' }));
    const coming = within(screen.getByRole('list', { name: 'Upcoming gate reviews' }));
    expect(flagged.queryByText('Pilot 5')).toBeNull();
    expect(coming.queryByText('Pilot 0')).toBeNull();
    const expand = screen.getByRole('button', { name: 'Show all 6 projects' });
    expand.focus();
    await user.keyboard('{Enter}');
    expect(expand).toHaveAttribute('aria-expanded', 'true');
    expect(flagged.getByText('Pilot 5')).toBeVisible();
    expect(coming.queryByText('Pilot 0')).toBeNull();
    await user.keyboard('{Enter}');
    expect(expand).toHaveFocus();
    expect(flagged.queryByText('Pilot 5')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show all 6 upcoming reviews' }));
    expect(coming.getAllByRole('link').map((a) => a.textContent)).toEqual(projects.map((p) => p.name).reverse());
  });

  it('dates the dashboard and links to the current or next staffing clash without carrying past weeks forward', () => {
    useStore.setState({ isHydrated: true, prismProjects: MATERIALS_SET.projects, portfolioSettings: MATERIALS_SET.portfolio.settings });
    const { rerender } = render(<><DashboardDate /><PrismDashboard /></>);
    expect(screen.getByText('Dec 24, 2026')).toHaveAttribute('datetime', '2026-12-24');
    const link = screen.getByRole('link', { name: /Kenji Watanabe/ });
    expect(link).toHaveAttribute('href', '/capacity#staffing-clashes');
    expect(link).toHaveTextContent('8 h short');
    expect(link).toHaveTextContent('Week of Jan 4, 2027');
    vi.setSystemTime(new Date('2027-01-08T12:00:00'));
    rerender(<PrismDashboard />);
    expect(screen.getByRole('link', { name: /Kenji Watanabe/ })).toBeVisible();
    vi.setSystemTime(new Date('2027-01-11T12:00:00'));
    rerender(<PrismDashboard />);
    expect(screen.queryByRole('link', { name: /Kenji Watanabe/ })).toBeNull();
  });
});
