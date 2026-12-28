import { checkLargeHistory } from './history-scale';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { collectErrors } from './page-errors';

test('portfolio snapshots survive reload, compare by date and return from backup after removal', async ({ page }) => {
  const errors: string[] = [];
  collectErrors(page, errors);
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Start Fresh' })).toBeVisible();
  await page.goto('/portfolio#history');

  const history = page.locator('#history');
  const timeline = history.getByRole('list', { name: 'Pipeline ECV over time' });
  for (const label of ['Before review', 'After review']) {
    await history.getByRole('textbox', { name: 'Snapshot name' }).fill(label);
    await history.getByRole('button', { name: 'Save snapshot' }).click();
    await expect(timeline.getByText(label, { exact: false })).toBeVisible();
    await expect(history.getByRole('textbox', { name: 'Snapshot name' })).toHaveValue('');
  }
  await page.reload();
  await expect(timeline.getByRole('listitem')).toHaveCount(3);
  const from = history.getByRole('combobox', { name: 'Compare from' });
  const to = history.getByRole('combobox', { name: 'Compare to' });
  await from.selectOption({ index: 1 });
  await to.selectOption({ index: 1 });
  await expect(history.getByText(/Before review .* → After review/)).toBeVisible();
  await expect(history.getByText(/comparable ECV change/)).toContainText('$0 comparable ECV change');

  const openData = async () => {
    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Data Management' }).click();
  };
  await openData();
  const download = page.waitForEvent('download');
  await page.getByTestId('export-json-btn').click();
  const backup = await readFile(await (await download).path());
  const { portfolio } = JSON.parse(backup.toString('utf8'));
  expect(portfolio.snapshots).toMatchObject([{ label: 'Before review' }, { label: 'After review' }]);
  expect(portfolio.snapshots[0].items[0].budgets).toHaveLength(4);

  await page.goto('/portfolio#history');
  await history.getByRole('button', { name: 'Remove snapshot' }).click();
  await history.getByRole('button', { name: 'Cancel' }).click();
  await expect(timeline.getByRole('listitem')).toHaveCount(3);
  await history.getByRole('button', { name: 'Remove snapshot' }).click();
  await history.getByRole('button', { name: 'Confirm removal' }).click();
  await expect(page.getByText('Snapshot removed', { exact: true })).toBeVisible();
  await page.reload();
  await expect(timeline.getByRole('listitem')).toHaveCount(2);
  await expect(timeline).toContainText('Before review');
  await expect(timeline).not.toContainText('After review');

  await openData();
  await page.getByTestId('import-file-input').setInputFiles({ name: 'history.json', mimeType: 'application/json', buffer: backup });
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace all data' }).click();
  await expect(page.getByText(/^Imported: /)).toBeVisible();
  await page.goto('/portfolio#history');
  await expect(timeline.getByRole('listitem')).toHaveCount(3);
  await expect(timeline).toContainText('After review');
  expect(errors).toEqual([]);
});

test('two years of monthly reviews for 300 projects fit in the browser and restore from JSON', async ({ page }) => {
  test.setTimeout(90_000);
  await checkLargeHistory(page, false);
});
