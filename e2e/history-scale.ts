import { newId } from '@/shared/lib/new-id';
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { exportToJson } from '@/composition/data/import-export';
import { makeProject } from '@/composition/testing/fixtures/minimal-project';
import { DEFAULT_PORTFOLIO_SETTINGS, makeEmptyPortfolio } from '@/modules/portfolio/model/prism-portfolio';
import { capturePortfolio } from '@/modules/portfolio/model/portfolio-snapshot';

/** Exercise the same two-year history and backup in both storage modes. */
export async function checkLargeHistory(page: Page, team: boolean) {
  const portfolio = makeEmptyPortfolio(DEFAULT_PORTFOLIO_SETTINGS);
  const projects = Array.from({ length: 300 }, (_, i) =>
    makeProject({ id: newId(), name: 'Materials development project ' + i,
      financials: { ...makeProject().financials, plannedCostByStage: { development: 600000, testing: 700000, launch: 500000 } }, portfolioId: portfolio.id }));
  portfolio.snapshots = Array.from({ length: 24 }, (_, month) =>
    capturePortfolio(projects, 'Month ' + (month + 1), 'capture-' + month, new Date(Date.UTC(2023, month, 1)).toISOString()));
  projects[0]!.financials.devCost += 100_000;
  const file = exportToJson({ projects, portfolio, ideas: [], scenarios: [], gateReviews: [], postLaunchReviews: [], objectives: [], scorecards: [] });
  const openData = async () => {
    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Data Management' }).click();
  };
  const restore = async (buffer: Buffer) => {
    await openData();
    await page.getByTestId('import-file-input').setInputFiles({ name: 'history.json', mimeType: 'application/json', buffer });
    await page.getByRole('alertdialog').getByRole('button', { name: team ? "Replace the team's data" : 'Replace all data' }).click();
    await expect(page.getByText(/^Imported: /)).toBeVisible({ timeout: 20_000 });
  };
  await restore(Buffer.from(file));
  await page.goto('/portfolio#history');
  const history = page.locator('#history');
  const timeline = history.getByRole('list', { name: 'Pipeline ECV over time' });
  await expect(timeline.getByRole('listitem')).toHaveCount(25);
  await history.getByRole('textbox', { name: 'Snapshot name' }).fill('Month 25');
  const request = team ? page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('/api/dal/portfolio')) : null;
  await history.getByRole('button', { name: 'Save snapshot' }).click();
  await expect(page.getByText('Portfolio snapshot saved', { exact: true })).toBeVisible();
  if (request) expect((await request).postDataBuffer()!.byteLength).toBeLessThan(500_000);

  await page.goto('/settings');
  await page.getByLabel('Annual portfolio revenue ($)').fill('70000000');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  await openData();
  const download = page.waitForEvent('download');
  await page.getByTestId('export-json-btn').click();
  const backup = await readFile(await (await download).path());
  const restored = JSON.parse(backup.toString('utf8')).portfolio;
  expect(restored.settings.portfolioRevenue).toBe(70_000_000);
  expect(restored.snapshots).toHaveLength(25);
  expect(restored.snapshots[0]).toEqual(portfolio.snapshots[0]);
  expect(restored.snapshots[24].items).toHaveLength(300);
  expect(restored).not.toHaveProperty('snapshotIndex');

  await page.goto('/portfolio#history');
  await history.getByRole('button', { name: 'Remove snapshot' }).click();
  await history.getByRole('button', { name: 'Confirm removal' }).click();
  await expect(page.getByText('Snapshot removed', { exact: true })).toBeVisible();
  await restore(backup);
  await page.goto('/portfolio#history');
  await expect(timeline.getByRole('listitem')).toHaveCount(26);
  await history.getByRole('combobox', { name: 'Compare from' }).selectOption('capture-0');
  await history.getByRole('combobox', { name: 'Compare to' }).selectOption({ index: 1 });
  await expect(history.getByText(/Month 1 .* → Month 25/)).toBeVisible();
  await expect(history.getByText(/comparable ECV change/)).toContainText('-$100,000 comparable ECV change · 300 comparable');
}
