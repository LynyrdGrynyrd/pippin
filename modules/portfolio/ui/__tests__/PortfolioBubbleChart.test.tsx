import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { MATERIALS_PROJECTS } from '@/composition/demo/demo-materials';
import { PS_DISCLAIMER } from '@/modules/prism/model';
import { describe, expect, it, vi } from 'vitest';

// The chart draws at its container's width; jsdom has none, so it draws at its 640px fallback:
// the plot runs x 72 to 616 and y 16 to 352, and the 50% line sits at x 344.
function evaluation(totalScore: number, ps: number) {
  return [{ calculations: { totalScore, ps } }];
}

/** At Gate 3 with $1,000 of cost ahead: worth `reward` if it succeeds. */
function financials(reward: number, ecv: number | null, resourcesRemaining: number) {
  return {
    pv: reward + 1000, devCost: 1000, validationCost: 0, commercializationCost: 0, feasibilityCost: 0, zeroCosts: ['validationCost', 'commercializationCost'],
    ecv, resourcesRemaining, resourcesRemainingUnit: 'dollars', cashFlows: [],
    ...(ecv !== null && { productivityIndex: ecv / resourcesRemaining }),
  };
}

const projects = [
  {
    id: '1', name: 'Alpha', status: 'active', stage: 'development', gateNumber: 3,
    innovationType: 'incremental',
    financials: financials(8000, 2000, 500),
    prismEvaluations: evaluation(75, 70),
  },
  {
    // PRISM score above 50 but Ps below 50%, like Robo-Picker (score 50, Ps 35%).
    id: '2', name: 'Beta', status: 'active', stage: 'scoping', gateNumber: 3,
    innovationType: 'transformational',
    financials: financials(2000, 300, 300),
    prismEvaluations: evaluation(60, 45),
  },
  {
    id: '3', name: 'Gamma', status: 'killed', stage: 'testing', gateNumber: 3,
    innovationType: 'adjacent',
    financials: financials(9000, 1000, 100),
    prismEvaluations: evaluation(80, 72),
  },
  {
    id: '4', name: 'Delta', status: 'on-hold', stage: 'scoping', gateNumber: 3,
    innovationType: 'adjacent',
    financials: financials(5000, 800, 100),
    prismEvaluations: [],
  },
];
/** Beta, likely but worth less than it costs once its chance is counted. */
const losing = { ...projects[1], prismEvaluations: evaluation(60, 60), financials: financials(2000, -100, 300) };

import { PortfolioBubbleChart } from '../PortfolioBubbleChart';
import { LABEL_CHAR_PX } from '../place-bubble-labels';

function textAt(label: string) {
  const node = screen.getByText(label);
  return { x: Number(node.getAttribute('x')), y: Number(node.getAttribute('y')) };
}

/** Each bubble is a link to its project; its circle carries the fill and the radius. */
function bubbles() {
  return screen.getAllByRole('link').flatMap((link) => {
    const circle = link.querySelector('circle');
    return circle ? [{ link, fill: circle.getAttribute('fill'), r: Number(circle.getAttribute('r')) }] : [];
  });
}

// Capture the text a phone-sized PNG would draw. jsdom has neither image decoding nor a canvas.
function exportPng() {
  const width = 254;
  const height = 400;
  const svg = screen.getByRole('group');
  Object.defineProperty(svg, 'viewBox', { value: { baseVal: { width, height } } });
  const measure = (text: string) => text.replaceAll('W', 'WW').length * 7;
  const lines: { text: string; right: number; y: number }[] = [];
  const context = {
    fillRect: vi.fn(), drawImage: vi.fn(),
    measureText: (text: string) => ({ width: measure(text) }),
    fillText: (text: string, x: number, y: number) => lines.push({ text, right: x + measure(text), y }),
  };
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png,');
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement) {
    this.width = width;
    this.height = height;
    this.dispatchEvent(new Event('load'));
  });
  try {
    screen.getByRole('button', { name: 'Export PNG' }).click();
    return { lines, width, height: (canvas.mock.contexts[0] as HTMLCanvasElement).height };
  } finally {
    vi.restoreAllMocks();
  }
}

describe('PortfolioBubbleChart', () => {
  it('fits the entire numbered key, status and mixed-unit note into a narrow PNG', () => {
    const name = 'Chemically Recycled PE Film Grade ' + 'W'.repeat(65);
    const flagged = { ...projects[1], name, status: 'red-flag', financials: { ...projects[1]!.financials, resourcesRemainingUnit: 'person-days' } };
    render(<PortfolioBubbleChart projects={[projects[0], flagged] as never} />);
    const { lines, width, height } = exportPng();
    for (const line of lines) {
      expect(line.right).toBeLessThan(width);
      expect(line.y).toBeLessThan(height);
    }
    const text = lines.map((l) => l.text).join(' ');
    expect(text.replace(/\s+/g, '')).toContain(('1' + name + ' · Red Flag').replace(/\s+/g, ''));
    expect(text).toContain('Equal bubble sizes because projects use both dollars and person-days');
  });

  it('includes the scale and the Ps caveat even if the map has no numbered key', () => {
    render(<PortfolioBubbleChart projects={projects as never} />);
    expect(screen.queryByRole('list', { name: 'Names by number' })).toBeNull();
    const text = exportPng().lines.map((l) => l.text).join(' ');
    expect(text).toContain('Bubble area: resources remaining');
    expect(text).toContain(PS_DISCLAIMER);
  });

  it('gives one project alone its numbers, not a quadrant: there is nothing to compare it with', () => {
    render(<PortfolioBubbleChart projects={[projects[0]] as never} />);
    expect(screen.getByRole('heading', { name: 'Alpha: $8K if It Succeeds, a 70% Chance' })).toBeInTheDocument();
    expect(screen.queryByText('Pearls')).toBeNull();
    expect(screen.queryByText(/^Median/)).toBeNull();
  });

  // Bubbles at 80% fill measured 2.4-2.8:1 against the card; marks need 3:1.
  it('draws its bubbles at full strength', () => {
    const { container } = render(<PortfolioBubbleChart projects={projects as never} />);
    expect(container.querySelectorAll('circle[fill-opacity]')).toHaveLength(0);
  });

  it('counts Pearls by Ps and by the value if they succeed, not by PRISM score', () => {
    render(<PortfolioBubbleChart projects={projects as never} />);

    // Alpha and Beta are plotted; only Alpha has Ps >= 50% and a reward above the median.
    expect(screen.getByRole('heading', { name: '1 of 2 Projects Is a Pearl' })).toBeInTheDocument();
  });

  it('states the line between high and low reward on the chart: the median, not $0', () => {
    render(<PortfolioBubbleChart projects={projects as never} />);
    // Alpha's $8K and Beta's $2K.
    const label = screen.getByText('Median $5K');
    const ticks = [...document.querySelectorAll('text[text-anchor="end"]')].filter((t) => t.textContent?.startsWith('$'));
    const zero = Number(ticks.find((t) => t.textContent === '$0')?.getAttribute('y'));
    expect(Number(label.getAttribute('y'))).toBeLessThan(zero - 100);
    expect(screen.getByText(/High reward starts at the portfolio’s median, \$5K/)).toBeInTheDocument();
  });

  it('never calls a project with a negative ECV a Pearl or Bread & Butter, and says so at its bubble', async () => {
    const user = userEvent.setup();
    render(<PortfolioBubbleChart projects={[projects[0], losing] as never} />);
    expect(screen.getByText('Beta · Negative ECV')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Beta, Negative ECV: Ps (PRISM estimate) 60%, value if it succeeds $2K' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Table' }));
    expect(within(screen.getByRole('row', { name: /^Beta/ })).getAllByRole('cell')[1]).toHaveTextContent(/^Negative ECV$/);
  });

  it('lists the names a crowd has no room for, each by its number and linked', () => {
    // Twelve projects on the same spot: a few names fit around it.
    const crowd = Array.from({ length: 12 }, (_, i) => ({ ...projects[0], id: `c${i}`, name: `Crowded Project ${i}` }));
    render(<PortfolioBubbleChart projects={crowd as never} />);
    const key = within(screen.getByRole('list', { name: 'Names by number' })).getAllByRole('listitem');
    expect(key[0]).toHaveTextContent(/^1Crowded Project \d+$/);
    const written = [...document.querySelectorAll('svg[role="group"] text')].map((t) => t.textContent ?? '');
    for (const { name } of crowd) {
      const number = key.findIndex((item) => item.textContent?.replace(/^\d+(?=Crowded)/, '') === name) + 1;
      expect(number > 0 ? written.includes(String(number)) : written.includes(name), name).toBe(true);
    }
  });

  it("names a Pearl the project's own stage chances doubt", () => {
    render(<PortfolioBubbleChart projects={MATERIALS_PROJECTS} />);
    const note = screen.getByText(/On the stage chances behind the ECV/);
    expect(note).toHaveTextContent(/these cross the 50% line:.*Chemically Recycled PE Film Grade \(21%\)/);
    expect(within(note).getByRole('link', { name: 'Chemically Recycled PE Film Grade' })).toHaveAttribute('href', '/pipeline/proj-chem-recycled-pe/financials');
    expect(note).not.toHaveTextContent(/PCR-Ready Color Concentrate \(/);
  });

  it('keeps active bubbles gray and colors flagged ones', () => {
    const flagged = projects.map((p) => (p.id === '2' ? { ...p, status: 'red-flag' } : p));
    render(<PortfolioBubbleChart projects={flagged as never} />);

    expect(bubbles().map((b) => b.fill)).toEqual(['var(--viz-context)', 'var(--viz-critical)']);
    expect(screen.getByText('Red Flag')).toBeInTheDocument();
  });

  it('names the status beside an on-hold or red-flag bubble, not beside an active one', () => {
    const held = projects.map((p) => (p.id === '2' ? { ...p, status: 'on-hold' } : p));
    render(<PortfolioBubbleChart projects={held as never} />);

    // Beta sits left of the 50% line, with room to its right.
    expect(screen.getByText('Beta · On Hold')).toBeInTheDocument();
    expect(screen.queryByText(/Alpha ·/)).not.toBeInTheDocument();
  });

  it("shows each legend status with the status's own icon", () => {
    const flagged = projects.map((p) => (p.id === '2' ? { ...p, status: 'red-flag' } : p));
    render(<PortfolioBubbleChart projects={flagged as never} />);

    const items = within(screen.getByRole('list', { name: 'Status' })).getAllByRole('listitem');
    expect(items.map((item) => [item.textContent, item.querySelector('svg')?.classList.contains('lucide-circle-play')])).toEqual([
      ['Active', true],
      ['Red Flag', false],
    ]);
    expect(items[1]!.querySelector('svg')).toHaveClass('lucide-flag');
  });

  it('lists each plotted project with its quadrant in the table', async () => {
    const user = userEvent.setup();
    render(<PortfolioBubbleChart projects={projects as never} />);

    await user.click(screen.getByRole('button', { name: 'Table' }));
    const rows = within(screen.getByRole('table')).getAllByRole('row').map((r) =>
      within(r).queryAllByRole('cell').map((c) => c.textContent));
    expect(rows.slice(1)).toEqual([
      ['Alpha', 'Pearl', '70%', '$8K', '$2K', '4.00', '$500', 'Active'],
      ['Beta', 'White Elephant', '45%', '$2K', '$300', '1.00', '$300', 'Active'],
    ]);
  });

  it("places Cooper's quadrants by probability (x) and reward (y)", () => {
    render(<PortfolioBubbleChart projects={projects as never} />);

    const pearls = textAt('Pearls');
    const oysters = textAt('Oysters');
    const bread = textAt('Bread & Butter');
    const elephants = textAt('White Elephants');
    // High probability is right of the 50% line; high reward is at the top.
    expect(pearls.x).toBeGreaterThan(344);
    expect(bread.x).toBeGreaterThan(344);
    expect(oysters.x).toBeLessThan(344);
    expect(elephants.x).toBeLessThan(344);
    expect(oysters.y).toBe(pearls.y);
    expect(bread.y).toBe(elephants.y);
    expect(pearls.y).toBeLessThan(bread.y);
    // Labels sit just inside the plot's top and bottom edges (y 16 to 352),
    // clear of the reward line, and the left pair starts at the plot's left edge.
    expect(pearls.y).toBe(30);
    expect(bread.y).toBe(346);
    expect(oysters.x).toBe(80);
  });

  it('leaves off a quadrant name too wide for its half of a narrow plot', () => {
    // A 300px container leaves a 204px plot: 102px a side, too narrow for "White Elephants".
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    render(<PortfolioBubbleChart projects={projects as never} />);
    width.mockRestore();

    expect(screen.getByText('Pearls')).toBeInTheDocument();
    expect(screen.getByText('Oysters')).toBeInTheDocument();
    expect(screen.queryByText('White Elephants')).not.toBeInTheDocument();
  });

  it('moves the median left and skips an obscured quadrant name on a 320px phone', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(254);
    render(<PortfolioBubbleChart projects={MATERIALS_PROJECTS} />);
    width.mockRestore();
    expect(textAt('Median $8.7M').x).toBe(72);
    expect(screen.queryByText('Pearls')).toBeNull();
    expect(screen.getByRole('link', { name: /Chemically Recycled PE Film Grade, Pearl,/ })).toBeInTheDocument();
  });

  it('keeps the median in the notes and PNG when both ends of the line are occupied', () => {
    const at = (ps: number) => ({
      ...projects[0], id: 'edge' + ps, prismEvaluations: evaluation(75, ps), financials: financials(4000, 200, 300),
    });
    render(<PortfolioBubbleChart projects={[projects[0], projects[1], at(2), at(98)] as never} />);
    expect(screen.queryByText('Median $4K')).toBeNull();
    expect(screen.getByText(/High reward starts at the portfolio’s median, \$4K/)).toBeInTheDocument();
    expect(exportPng().lines.map((l) => l.text)).toContain('Median $4K');
  });

  it('puts a wide product code in the key even when average letters would fit on the chart', () => {
    const name = 'W'.repeat(55);
    render(<PortfolioBubbleChart projects={[{ ...projects[0], name }] as never} />);
    const key = screen.getByRole('list', { name: 'Names by number' });
    expect(within(key).getByRole('link', { name })).toHaveAttribute('href', '/pipeline/1');
    expect(screen.getByRole('group')).not.toHaveTextContent(name);
  });

  it('moves a quadrant name to its other corner when a bubble sits on it', () => {
    // Alpha at 56% and the top of the axis covers the corner beside the 50% line.
    const covering = { ...projects[0], prismEvaluations: evaluation(75, 56) };
    render(<PortfolioBubbleChart projects={[covering, projects[1]] as never} />);

    const width = 'Pearls'.length * LABEL_CHAR_PX;
    expect(textAt('Pearls').x).toBeCloseTo(616 - 8 - width);
    expect(textAt('Bread & Butter').x).toBe(352);
  });

  it('names the projects it leaves off, each linked to what it lacks, and carries the Ps disclaimer', () => {
    const noCashFlow = { ...projects[0], id: '5', name: 'Epsilon', financials: financials(0, null, 100) };
    render(<PortfolioBubbleChart projects={[...projects, noCashFlow] as never} />);

    expect(screen.getByText(/Not plotted, without a PRISM score or ECV: /)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Delta' })).toHaveAttribute('href', '/pipeline/4/prism');
    expect(screen.getByRole('link', { name: 'Epsilon' })).toHaveAttribute('href', '/pipeline/5/financials');
    expect(screen.getByText(/Ps approximation from examples Cooper published \(2025\)/)).toBeInTheDocument();
  });

  it('lists only the statuses it plots', () => {
    const flagged = projects.map((p) => (p.id === '2' ? { ...p, status: 'red-flag' } : p));
    render(<PortfolioBubbleChart projects={flagged as never} />);

    const legend = within(screen.getByRole('list', { name: 'Status' }));
    expect(legend.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Active', 'Red Flag']);
  });

  it('drops the legend when every bubble has the same status', () => {
    render(<PortfolioBubbleChart projects={projects as never} />);

    expect(screen.queryByRole('list', { name: 'Status' })).not.toBeInTheDocument();
  });

  it('says what to do when nothing can be plotted, naming five projects at most', () => {
    const unscored = Array.from({ length: 42 }, (_, i) => ({ ...projects[3], id: `u${i}`, name: `Unscored ${i}` }));
    const { rerender } = render(<PortfolioBubbleChart projects={unscored as never} />);

    expect(screen.getByRole('heading', { name: 'No Scored Projects to Map' })).toBeInTheDocument();
    expect(screen.getByText(/^A project needs a PRISM score and an ECV\. Start with/)).toHaveTextContent(
      'Start with Unscored 0, Unscored 1, Unscored 2, Unscored 3, Unscored 4 and 37 more.',
    );
    expect(screen.getAllByRole('link')).toHaveLength(5);
    rerender(<PortfolioBubbleChart projects={[]} />);
    expect(screen.getByRole('link', { name: 'Pipeline' })).toHaveAttribute('href', '/pipeline');
    expect(document.querySelector('svg')).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Table|Export PNG)$/ })).not.toBeInTheDocument();
  });

  it('names the chart after its title', () => {
    render(<PortfolioBubbleChart projects={projects as never} />);

    expect(screen.getByRole('group', { name: '1 of 2 Projects Is a Pearl' })).toBeInTheDocument();
  });

  it('links each bubble to its project, named by its quadrant, Ps and value', () => {
    render(<PortfolioBubbleChart projects={projects as never} />);

    expect(bubbles().map(({ link }) => [link.getAttribute('aria-label'), link.getAttribute('href')])).toEqual([
      ['Alpha, Pearl: Ps (PRISM estimate) 70%, value if it succeeds $8K', '/pipeline/1'],
      ['Beta, White Elephant: Ps (PRISM estimate) 45%, value if it succeeds $2K', '/pipeline/2'],
    ]);
  });

  it('sizes bubble area, not radius, by resources remaining', () => {
    render(<PortfolioBubbleChart projects={projects as never} />);

    // Alpha holds the most (500): 600 px². Beta's 300 is 60% of it: 60 + 540 × 0.6 = 384 px².
    const [alpha, beta] = bubbles().map(({ r }) => Math.PI * r * r);
    expect(alpha).toBeCloseTo(600);
    expect(beta).toBeCloseTo(384);
  });

  it('shows equal bubbles for mixed units and keeps both projects and their own units in the table', async () => {
    const user = userEvent.setup();
    const days = { ...projects[1], financials: { ...projects[1]!.financials, resourcesRemainingUnit: 'person-days' } };
    render(<PortfolioBubbleChart projects={[projects[0], days] as never} />);
    const [a, b] = bubbles();
    expect(a!.r).toEqual(b!.r);
    expect(screen.getByText(/Equal bubble sizes.*dollars.*person-days/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Table' }));
    expect(screen.getByRole('row', { name: /Alpha/ })).toHaveTextContent('$500');
    const beta = screen.getByRole('row', { name: /Beta/ });
    expect(beta).toHaveTextContent('300 person-days');
    expect(beta).toHaveTextContent('1.00 per person-day');
  });

  it('ticks the value on round amounts that take in $0, and below it when a project loses even if it succeeds', () => {
    const ticks = () =>
      [...document.querySelectorAll('text[text-anchor="end"]')].map((t) => t.textContent ?? '').filter((text) => /^-?\$/.test(text));
    const { unmount } = render(<PortfolioBubbleChart projects={projects as never} />);
    expect(ticks()).toEqual(['$0', '$2K', '$4K', '$6K', '$8K']);
    unmount();

    const sunk = { ...projects[1], financials: financials(-900, -950, 300) };
    render(<PortfolioBubbleChart projects={[projects[0], sunk] as never} />);
    expect(ticks()[0]).toBe('-$2K');
  });

  it("shows a bubble's details on hover and on focus", async () => {
    const user = userEvent.setup();
    render(<PortfolioBubbleChart projects={projects as never} />);
    const [alpha] = bubbles();

    await user.hover(alpha!.link);
    expect(screen.getByText('PRISM score: 75.0')).toBeInTheDocument();
    await user.unhover(alpha!.link);
    expect(screen.queryByText('PRISM score: 75.0')).not.toBeInTheDocument();

    alpha!.link.focus();
    expect(await screen.findByText('PRISM score: 75.0')).toBeInTheDocument();
  });

  it('updates the details without rereading the rest of the portfolio on hover or focus', async () => {
    const user = userEvent.setup();
    const beta = projects[1]!;
    const read = vi.fn(() => beta.financials);
    const tracked = { ...beta, get financials() { return read(); } };
    render(<PortfolioBubbleChart projects={[projects[0], tracked] as never} />);
    const [alpha] = bubbles();
    expect(read).toHaveBeenCalled();
    read.mockClear();
    await user.hover(alpha!.link);
    expect(screen.getByText('PRISM score: 75.0')).toBeVisible();
    act(() => alpha!.link.focus());
    await user.unhover(alpha!.link);
    expect(screen.getByText('PRISM score: 75.0')).toBeVisible();
    expect(read).not.toHaveBeenCalled();
  });

  it('keeps the focused bubble ringed when the pointer leaves another', async () => {
    const user = userEvent.setup();
    render(<PortfolioBubbleChart projects={projects as never} />);
    const [alpha, beta] = bubbles();

    alpha!.link.focus();
    await user.hover(beta!.link);
    await user.unhover(beta!.link);
    expect(alpha!.link.querySelector('circle')?.getAttribute('stroke')).toBe('var(--color-foreground)');
    expect(screen.getByText('PRISM score: 75.0')).toBeInTheDocument();
  });

  it('is drawn for paper from beforeprint on, before the browser counts the pages', () => {
    render(<PortfolioBubbleChart projects={projects as never} />);
    const chart = screen.getByRole('group', { name: /Pearls?$/ });
    const onScreen = chart.getAttribute('viewBox');
    act(() => void window.dispatchEvent(new Event('beforeprint')));
    expect(chart).toHaveAttribute('viewBox', '0 0 664 300');
    act(() => void window.dispatchEvent(new Event('afterprint')));
    expect(chart).toHaveAttribute('viewBox', onScreen);
  });

  it('has no axe violations', async () => {
    const { container } = render(<PortfolioBubbleChart projects={projects as never} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
