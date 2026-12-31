import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import {
  LAUNCH_ODDS_ACCURACY,
  LAUNCH_ODDS_TITLE,
  type LaunchOddsAccuracy,
  type OddsPeriod,
} from '@/modules/methodology/model/launch-odds-accuracy';
import { LaunchOddsReport } from '../LaunchOddsReport';

vi.mock('next/link', () => ({
  default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

const share = (start: number, step: number) =>
  Array.from({ length: 10 }, (_, i) => ({ names: 100, forecast: start + i * step, observed: start + 0.02 + i * step }));

const period = (set: string, filed: number[]): OddsPeriod => ({
  set, filed, names: 1000, undecided: 12, forecast: 0.5, observed: 0.52, brier: 0.23, plainAverage: 0.5, rankedRight: 0.63, rankedRightByProductType: 0.54,
  against: {
    average: { brier: 0.25, gain: 0.08, range: [0.07, 0.09] },
    productType: { brier: 0.24, gain: 0.04, range: [0.03, 0.05] },
    sameNames: { brier: 0.239, gain: 0.038, range: [0.03, 0.05] },
    earlierTrial: { brier: 0.235, gain: 0.02, range: [0.01, 0.03], ends: [0.37, 0.69] },
  },
  tenths: share(0.25, 0.05),
});

const group = (label: string, observed: number) => ({ label, names: 500, forecast: 0.5, observed, gainOnAverage: 0.02, gainOnProductType: -0.03 });
const groups = {
  productType: [group('Tobacco and vaping', 0.42), group('Wine and spirits', 0.5)],
  filedBefore: [group('None', 0.51)],
  where: [group('Abroad', 0.49)],
  yearFiled: [group('2018', 0.6)],
};

const FINAL: LaunchOddsAccuracy = {
  ...LAUNCH_ODDS_ACCURACY,
  status: 'final',
  launch: { shownAverage: 0.53, groups, periods: [period('test_a', [2018, 2019]), period('test_b', [2020, 2021])] },
  survival: { shownAverage: 0.47, groups, periods: [period('survival_test', [2013, 2014])] },
};
const DEVELOPMENT: LaunchOddsAccuracy = {
  ...FINAL,
  status: 'development',
  launch: { ...FINAL.launch, periods: [period('dev_launch', [2016, 2017])] },
  survival: { ...FINAL.survival, periods: [period('dev_survival', [2011, 2012])] },
};

const text = () => document.body.textContent;

describe('LaunchOddsReport', () => {
  it.each([DEVELOPMENT, FINAL])('has no accessibility violations when its status is $status', async (accuracy) => {
    const { container } = render(<main><LaunchOddsReport accuracy={accuracy} /></main>);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('titles each chart with what the scores say', () => {
    const { unmount } = render(<LaunchOddsReport accuracy={DEVELOPMENT} />);
    const title = '72% of the tenth with the best odds reached the market, and 27% of the tenth with the worst';
    expect(screen.getByRole('figure', { name: title })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: title })).getAllByRole('listitem')[0]).toHaveTextContent('Odds said 70%, happened 72%');
    unmount();

    const worse = { ...period('dev', [2016]), tenths: share(0.1, 0.03) };
    render(<LaunchOddsReport accuracy={{ ...DEVELOPMENT, launch: { ...DEVELOPMENT.launch, periods: [worse] } }} />);
    expect(screen.queryByRole('figure', { name: title })).toBeNull();
    expect(screen.getByRole('figure', { name: '39% of the tenth with the best odds reached the market, and 12% of the tenth with the worst' })).toBeInTheDocument();
  });

  it('says how few of the names filed get through each step', () => {
    const steps = { filed: [2009, 2010, 2011, 2012], names: 1000, allowed: 0.8, launched: 0.41, stayed: 0.2 };
    render(<LaunchOddsReport accuracy={{ ...FINAL, steps }} />);
    expect(text()).toContain('Of 100 names filed from 2009 to 2012, 80 were allowed, 41 then reached the market and 20 were still registered 7.5 years later.');
  });

  it('says when the scores come from the years the method was built on, and only then', () => {
    const { unmount } = render(<LaunchOddsReport accuracy={DEVELOPMENT} />);
    expect(screen.getByText('Scored on 2016 and 2017 names while the method was still being built.')).toBeInTheDocument();
    expect(screen.getByText('Scored on 2011 and 2012 names while the method was still being built.')).toBeInTheDocument();
    expect(text()).toContain('are locked away. They will be scored once');
    unmount();

    render(<LaunchOddsReport accuracy={FINAL} />);
    expect(text()).not.toContain('still being built');
    expect(screen.getByText('Scored once, on names filed from 2018 to 2021, after the method was fixed. 24 names whose outcome was not known yet are left out.')).toBeInTheDocument();
    expect(text()).toContain('locked away until then, and scored once');
  });

  it('gives every scored period its charts, with the earlier trial once it has one', () => {
    render(<LaunchOddsReport accuracy={FINAL} />);
    expect(screen.getAllByRole('figure')).toHaveLength(6);
    expect(text()).toContain('1,000 names filed in 2018 and 2019');
    expect(text()).toContain('1,000 names filed in 2020 and 2021');
    fireEvent.click(screen.getAllByRole('button', { name: 'Table' })[1]!);
    expect(screen.getByRole('row', { name: 'The earlier trial, rebuilt without them 0.2350 2.0% 1.0% to 3.0% 37% 69%' })).toBeInTheDocument();
  });

  it('says what looking the names up found', () => {
    const traced = { names: 160, filed: [2018, 2019], onSale: { names: 71, launched: 51 }, notFound: { names: 89, launched: 29 } };
    render(<LaunchOddsReport accuracy={{ ...FINAL, traced }} />);
    expect(text()).toContain('They found 71 on sale or probably on sale, and 51 of those count as having reached the market. The other 20 are sold too, but that filing was never registered, so the odds miss them. Of the 89 they did not find, 29 count too');
  });

  it('says what else was counted, and only what was scored', () => {
    const { unmount } = render(<LaunchOddsReport accuracy={FINAL} />);
    expect(text()).not.toContain('However they end');
    expect(text()).not.toContain('without proof of use counted too');
    unmount();

    const sure = [2018, 2020].map((year) => ({
      ...period(`${year}`, [year, year + 1]), aheadEitherWay: true, countingRegistered: { observed: 0.55, gainOnProductType: 0.05 },
      splitOff: { names: 20, observed: 0.91, without: { forecast: 0.5, observed: 0.51 } },
    }));
    render(<LaunchOddsReport accuracy={{ ...FINAL, launch: { ...FINAL.launch, periods: sure } }} />);
    expect(text()).toContain('24 names whose outcome was not known yet are left out. However they end, the odds keep less error');
    expect(text()).toContain('20 of the names were split off another application after filing, and 91% of those did. Without them the odds said 50%, and 51% did.');
    expect(text()).toContain('With names registered without proof of use counted too, 55% did, and the odds made 5% less error than the average by product type.');
  });

  it('shows no axes and no bars without scores', () => {
    const empty = { shownAverage: 0.53, periods: [], groups: { productType: [], filedBefore: [], where: [], yearFiled: [] } };
    render(<LaunchOddsReport accuracy={{ ...DEVELOPMENT, launch: empty, survival: { ...DEVELOPMENT.survival, periods: [{ ...period('dev', [2011]), tenths: [] }] } }} />);
    expect(screen.getAllByRole('figure', { name: 'No names scored yet' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Table' })).toBeNull();
    expect(text()).not.toMatch(/NaN|undefined/);
  });

  it('counts the names behind each group it fails for', () => {
    render(<LaunchOddsReport accuracy={DEVELOPMENT} />);
    const table = screen.getByRole('region', { name: 'Launch: no better than an average for 2 of 2 product types, and furthest off for tobacco and vaping' });
    expect(within(table).getByRole('row', { name: 'Tobacco and vaping 500 50% 42% 8 too high 2% less 3% more' })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: 'Wine and spirits 500 50% 50% 0 2% less 3% more' })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: '2018 500 50% 60% 10 too low 2% less 3% more' })).toBeInTheDocument();
  });

  it('says how many product types are far off, those with few names apart, and how the newest year did', () => {
    const productType = [group('Tobacco and vaping', 0.42), group('Wine and spirits', 0.5), { ...group('Ropes, tents and sacks', 0.44), names: 203 }];
    render(<LaunchOddsReport accuracy={{ ...FINAL, launch: { ...FINAL.launch, groups: { ...groups, productType } } }} />);
    expect(text()).toContain('Of the types with 500 names or more, 1 is off by more than 5 points');
    expect(text()).toContain('So is 1 with fewer names: Ropes, tents and sacks.');
    expect(text()).toContain('For names filed in 2018 the odds were 10 points too low. Rates move, so they need learning again.');
  });

  it('explains the average beside the odds, which is not the one they are scored against', () => {
    render(<LaunchOddsReport accuracy={FINAL} />);
    expect(text()).toContain('The plain average is 50%, the share of older names, given to every name. The 53% beside the odds in a project is the share when they were learned.');
  });

  it('never gives commercial success as what the odds foretell', () => {
    render(<LaunchOddsReport accuracy={FINAL} />);
    const sentences = text().split(/(?<=\.)/).filter((sentence) => /commercial(ly)? succe/i.test(sentence));
    expect(sentences).toEqual([' They are not Pc, the chance of commercial success, so never enter them as Pc.']);
  });

  it('has one name: its heading, its breadcrumb and its browser tab', () => {
    render(<LaunchOddsReport accuracy={DEVELOPMENT} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(LAUNCH_ODDS_TITLE);
    const app = join(__dirname, '..', '..', '..', '..', 'app', '(app)');
    expect(readFileSync(join(app, 'methodology', 'launch-odds', 'page.tsx'), 'utf8')).toContain(`title: '${LAUNCH_ODDS_TITLE} | Methodology | Pippin'`);
    expect(readFileSync(join(app, 'layout.tsx'), 'utf8')).toContain("'launch-odds': LAUNCH_ODDS_TITLE");
  });
});
