import { expect, test } from '@playwright/test';
import { collectErrors } from './page-errors';

test('the pilot adds ten projects, preserves existing ones and explains a revised estimate', async ({ page }) => {
  const errors: string[] = [];
  collectErrors(page, errors);
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Start Fresh' })).toBeVisible();
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Data Management' }).click();
  await page.getByTestId('update-csv-file-input').setInputFiles('docs/showcase/pilot-projects.csv');
  const preview = page.getByRole('alertdialog');
  await expect(preview).toContainText('10 projects to add');
  await preview.getByRole('button', { name: 'Add and update' }).click();
  await expect(page.getByText('pilot-projects.csv: 10 projects added')).toBeVisible();

  await page.goto('/portfolio#history');
  const history = page.locator('#history');
  await history.getByLabel('Snapshot name').fill('First estimate');
  await history.getByRole('button', { name: 'Save snapshot' }).click();
  await expect(history.getByLabel('Snapshot name')).toHaveValue('');
  const rows = history.locator('ul li');
  await expect(rows.filter({ hasText: 'Pilot Drift' })).toContainText('-$520,500');
  await expect(rows.filter({ hasText: 'Pilot Shoal' })).toContainText('-$207,000');

  await page.goto('/pipeline');
  await expect(page.getByRole('link', { name: 'Chemically Recycled PE Film Grade' })).toBeVisible();
  await page.getByRole('link', { name: 'Pilot Tidewrap' }).click();
  await page.getByRole('navigation', { name: 'Project' }).getByRole('link', { name: 'Financials' }).click();
  const estimate = page.getByLabel('Development estimate (D, $)');
  await expect(estimate).toHaveValue('300,000');
  await estimate.fill('400000');
  await estimate.press('Tab');
  await expect(page.getByText('$1,766,000', { exact: true })).toBeVisible();
  await page.goto('/portfolio#history');
  await expect(history.getByText(/comparable ECV change/)).toContainText('-$100,000 comparable ECV change');
  await expect(rows.filter({ hasText: 'Pilot Tidewrap' })).toContainText('Estimate $300,000 → $400,000');
  expect(errors).toEqual([]);
});
