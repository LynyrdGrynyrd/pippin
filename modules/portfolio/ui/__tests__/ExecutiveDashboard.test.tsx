import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { useStore } from '@/composition/store';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { capturePortfolio, snapshotSummary } from '../../model/portfolio-snapshot';
import { ExecutiveDashboard } from '../ExecutiveDashboard';

const project = makeProject({ name: 'Pilot', nextGateDate: '2026-12-20' });
const baseline = capturePortfolio([project], 'Quarterly review', 'first', '2026-12-15T12:00:00.000Z');
const portfolio = MATERIALS_SET.portfolio;

describe('ExecutiveDashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00') });
    useStore.setState({
      isHydrated: true, prismProjects: [project], prismPortfolio: portfolio, gateReviews: [],
      isGateReviewsHydrated: true, scorecards: [], loadFailures: [],
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useStore.setState(useStore.getInitialState());
  });

  it('points editors to a first capture and keeps the meeting read-only for viewers', async () => {
    const { container } = render(<ExecutiveDashboard />);
    expect(screen.getByRole('link', { name: 'Save first snapshot' })).toHaveAttribute('href', '/portfolio#history');
    expect(screen.getByRole('link', { name: 'Start meeting' })).toHaveAttribute('href', '/portfolio/review?meeting=1');
    expect(screen.getByText('1 overdue gate')).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
    cleanup();
    useStore.setState({ viewerRole: 'viewer' });
    render(<ExecutiveDashboard />);
    expect(screen.queryByText('Save first snapshot')).toBeNull();
    expect(screen.getByRole('link', { name: 'Open meeting' })).toBeVisible();
  });

  it('shows a matched change and a decision recorded after the capture, even for an earlier review date', async () => {
    const review = {
      id: 'new', createdAt: '2026-12-16T12:00:00.000Z', updatedAt: '2026-12-16T12:00:00.000Z',
      reviewDate: '2026-12-01', decision: 'hold' as const, gateNumber: 4, projectId: project.id,
      rationale: 'Recheck supply', attendees: [], deliverables: [], mustMeet: [], shouldMeet: [],
    };
    useStore.setState({
      prismPortfolio: { ...portfolio, snapshots: [baseline] },
      prismProjects: [{ ...project, financials: { ...project.financials, devCost: 700000 } }],
      gateReviews: [review, { ...review, id: 'old', createdAt: baseline.capturedAt }],
    });
    const { container } = render(<ExecutiveDashboard />);
    const changes = within(screen.getByRole('region', { name: 'Since the last review' }));
    expect(changes.getByText(/Quarterly review/)).toBeVisible();
    expect(changes.getByText('$1,112,500 → $1,012,500')).toBeVisible();
    expect(changes.getByRole('link', { name: /Gate 4.*Pilot/ })).toHaveAttribute('href', '/pipeline/proj-1/one-pager?review=new');
    expect(changes.getByRole('link', { name: 'Pilot' })).toHaveAttribute('href', '/pipeline/proj-1');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('loads only the latest team capture, reports a failed read and retries', async () => {
    const readSnapshot = vi.fn().mockRejectedValueOnce(new Error('read failed')).mockResolvedValueOnce(baseline);
    useStore.setState({ prismPortfolio: { ...portfolio, snapshotIndex: [snapshotSummary(baseline)] }, readSnapshot });
    render(<ExecutiveDashboard />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be loaded/);
    expect(screen.queryByText(/No changes/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Retry comparison' }));
    expect(await screen.findByText(/No changes/)).toBeVisible();
    expect(readSnapshot.mock.calls).toEqual([['first'], ['first']]);
  });

  it('withholds incomplete sections and never substitutes zero for an unread or unvalued project', () => {
    const ai = makeProject({ name: 'Adoption', trackType: 'ai-adoption', processVariant: 'rapid' });
    useStore.setState({ prismProjects: [ai], prismPortfolio: { ...portfolio, snapshots: [baseline] } });
    const { rerender } = render(<ExecutiveDashboard agendaIncomplete />);
    expect(screen.getByText(/Not computed for AI-adoption projects/)).toBeVisible();
    expect(screen.getByText(/No comparable ECV/)).toBeVisible();
    expect(screen.queryByText('$0')).toBeNull();
    expect(screen.queryByRole('link', { name: /meeting/i })).toBeNull();
    expect(screen.getByText(/Gate agenda unavailable/)).toBeVisible();
    rerender(<ExecutiveDashboard planIncomplete />);
    expect(screen.queryByText(/Quarterly review/)).toBeNull();
    expect(screen.getByText(/Executive view unavailable/)).toBeVisible();
  });

  it('shows the next staffing clash, then retires it after its week', () => {
    useStore.setState({ prismProjects: MATERIALS_SET.projects, portfolioSettings: portfolio.settings });
    const { rerender } = render(<ExecutiveDashboard />);
    const link = screen.getByRole('link', { name: /Kenji Watanabe/ });
    expect(link).toHaveAttribute('href', '/capacity#staffing-clashes');
    expect(link).toHaveTextContent('8 h short');
    vi.setSystemTime(new Date('2027-01-11T12:00:00'));
    rerender(<ExecutiveDashboard />);
    expect(screen.queryByRole('link', { name: /Kenji Watanabe/ })).toBeNull();
  });
});
