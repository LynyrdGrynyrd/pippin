import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import BoardPackView from '../BoardPackView';

const demo = MATERIALS_SET;
const options = {
  name: 'Materials', projects: demo.projects, reviews: demo.gateReviews, today: '2026-12-31', day: demo.gateReviews[0]!.reviewDate,
  plan: demo.portfolio.settings.capacityPlan, flagged: [], excluded: new Set<string>(),
  onBack: vi.fn(), returnToReview: false, workbook: <button>Excel</button>,
};

describe('Board pack controls', () => {
  afterEach(cleanup);

  it('blocks printing and both downloads when records are unreadable', () => {
    render(<BoardPackView {...options} exportProblem={() => 'Could not load projects.'} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load projects.');
    expect(screen.queryByRole('button', { name: /PowerPoint|Excel|Print/ })).toBeNull();
    expect(screen.queryByText('$22.9M')).toBeNull();
  });

  it('shows the pack and all three formats with an accessible minutes picker', async () => {
    const { container } = render(<BoardPackView {...options} exportProblem={() => null} />);
    expect(screen.getByRole('combobox', { name: 'Minutes for' })).toHaveValue(options.day);
    expect(screen.getAllByRole('button', { name: /PowerPoint|Excel|Print/ })).toHaveLength(3);
    expect(await axe(container)).toHaveNoViolations();
  });
});
