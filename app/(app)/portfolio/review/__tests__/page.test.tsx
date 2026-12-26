import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteUnreadRecords } from '@/composition/data/unread-records';
import { useStore } from '@/composition/store';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import PortfolioReviewPage from '../page';

vi.mock('@/modules/strategy/ui/StrategicBucketsChart', () => ({ StrategicBucketsChart: () => null }));
vi.mock('@/modules/portfolio/ui/EndMarketEcvChart', () => ({ EndMarketEcvChart: () => null }));

describe('Portfolio Review with a partial team response', () => {
  beforeEach(() => {
    useStore.setState({
      isHydrated: true,
      isGateReviewsHydrated: true,
      prismProjects: [makeProject({ id: 'film', name: 'Film', stage: 'development', status: 'red-flag' })],
    });
  });

  afterEach(() => {
    act(() => {
      noteUnreadRecords('projects', 0, 2);
      noteUnreadRecords('gateReviews', 0, 2);
      noteUnreadRecords('scenarios', 0, 2);
    });
  });

  it('withholds incomplete totals and restores them when the missing projects arrive', () => {
    noteUnreadRecords('projects', 1, 2);
    render(<PortfolioReviewPage />);
    expect(screen.getByText(/Portfolio review unavailable/)).toBeVisible();
    expect(screen.queryByText('Pipeline ECV')).toBeNull();
    act(() => noteUnreadRecords('projects', 0, 2));
    expect(screen.getByText('Pipeline ECV')).toBeVisible();
  });

  it('withholds only the agenda for unread reviews and ignores unrelated omissions', () => {
    noteUnreadRecords('scenarios', 1, 2);
    render(<PortfolioReviewPage />);
    const print = screen.getByRole('button', { name: 'Print' });
    expect(print).toBeEnabled();
    act(() => noteUnreadRecords('gateReviews', 1, 2));
    expect(print).toBeDisabled();
    expect(screen.getByText(/Gate agenda unavailable/)).toBeVisible();
    expect(screen.getByText('Pipeline ECV')).toBeVisible();
    act(() => noteUnreadRecords('gateReviews', 0, 2));
    expect(print).toBeEnabled();
    expect(screen.getByRole('region', { name: 'Gate agenda (1)' })).toBeVisible();
  });
});
