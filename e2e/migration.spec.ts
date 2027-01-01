import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { collectErrors } from './page-errors';

test('a disputed development estimate requires a choice and links back to the imported sources after reload', async ({ page }) => {
  const errors: string[] = [];
  collectErrors(page, errors);
  await page.goto('/migration');
  await page.getByRole('button', { name: 'Try fictional files' }).click();
  const review = page.getByRole('button', { name: 'Review changes' });
  await expect(review).toBeDisabled();
  const chosen = page.getByRole('radio', { name: '$180,000' });
  await chosen.check();
  await review.press('Enter');
  const preview = page.getByRole('alertdialog');
  await expect(preview.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(review).toBeFocused();
  await expect(chosen).toBeChecked();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Add and update' }).click();
  await expect(page.getByRole('heading', { name: 'Imported sources' })).toBeVisible();
  await page.reload();
  await page.getByText('Harbor Weave', { exact: true }).click();
  await page.getByRole('link', { name: 'Current financials' }).click();
  await expect(page.getByLabel('Development estimate (D, $)')).toHaveValue('180,000');
  await page.getByRole('link', { name: 'Review imported sources' }).click();
  await expect(page.getByText('Not selected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Minutes.txt · Line 2' }).click();
  await expect(page.getByRole('dialog')).toContainText('$180,000');
  expect(errors).toEqual([]);
});

test('a filtered migration returns to hidden conflicts and preserves selections across pages @engines', async ({ page }) => {
  const errors: string[] = [];
  collectErrors(page, errors);
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto('/migration');
  const rows = Array.from({ length: 21 }, (_, i) => `Forecast ${i + 1},${i + 1}000,${i === 0 ? '' : '500'}`);
  await page.getByLabel('Project files').setInputFiles([
    { name: 'numbers.csv', mimeType: 'text/csv', buffer: Buffer.from(['Name,Development cost,Launch cost', ...rows].join('\n')) },
    { name: 'minutes.txt', mimeType: 'text/plain', buffer: Buffer.from('Project: Forecast 21\nDevelopment cost: 22000') },
  ]);
  const submit = page.getByRole('button', { name: 'Review changes' });
  await expect(submit).toBeDisabled();
  await expect(page.getByText('Blank inputs (1)')).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.addStyleTag({ content: 'html { font-size: 100% !important; }' });
  const search = page.getByRole('searchbox', { name: 'Search inputs and sources' });
  await search.fill('Forecast 8');
  await expect(page.getByText('Forecast 8', { exact: true })).toBeVisible();
  await expect(submit).toBeDisabled();
  await page.getByRole('button', { name: 'Find conflict' }).click();
  await expect(page.getByRole('radio', { name: '$21,000' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: '$22,000' })).toBeChecked();
  await page.getByRole('button', { name: 'Previous projects' }).click();
  await search.fill('minutes.txt');
  await expect(page.getByRole('radio', { name: '$22,000' })).toBeChecked();
  await expect(page.getByRole('radio', { name: '$21,000' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await submit.click();
  const preview = page.getByRole('alertdialog');
  await expect(preview).toContainText('21 projects to add');
  await expect(preview).toContainText('$22,000');
  await page.keyboard.press('Escape');
  await expect(submit).toBeFocused();
  expect(errors).toEqual([]);
});

test('the reconciliation download includes all files and decisions before and after confirmation', async ({ page }) => {
  const errors: string[] = [];
  collectErrors(page, errors);
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto('/migration');
  await page.getByLabel('Project files').setInputFiles([
    { name: 'Plan.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,Development cost,Launch cost,ECV\nQuartz,18000,,=A1\nAmber,3200,0,1234') },
    { name: 'Minutes.txt', mimeType: 'text/plain', buffer: Buffer.from('Project: Quartz\nDevelopment cost: 17500') },
  ]);
  const download = async () => {
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download reconciliation CSV' }).click();
    const file = await downloading;
    return readFile(await file.path(), 'utf8');
  };
  await page.getByRole('button', { name: 'Needs attention 1' }).click();
  await expect(page.getByText('Amber', { exact: true })).toHaveCount(0);
  const draft = await download();
  expect(draft).toContain('Draft,');
  expect(draft).toContain('Unresolved conflicts,1');
  expect(draft).toContain('Plan.csv,C2,Launch cost,');
  expect(draft).toContain('Plan.csv,C3,Launch cost,0,0');
  expect(draft).toContain("Plan.csv,D2,ECV,'=A1");
  await page.getByRole('radio', { name: '$17,500' }).check();
  await page.getByRole('button', { name: 'Review changes' }).click();
  await page.getByRole('button', { name: 'Add and update' }).click();
  const receipt = page.getByRole('region', { name: 'Import complete' });
  await expect(receipt).toContainText('2 projects added');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const saved = await download();
  expect(saved).toContain('Saved,');
  expect(saved).toContain('Unresolved conflicts,0');
  expect(saved).toContain('Plan.csv,B2,Development cost,18000,18000,,17500,17500,Not selected');
  expect(saved).toContain('Minutes.txt,Line 2,Development cost,17500,17500,,17500,17500,Selected');
  await receipt.getByRole('link', { name: 'Open Quartz' }).click();
  await expect(page).toHaveURL(/\/pipeline\/[^/]+$/);
  await expect(page.getByRole('heading', { name: 'Quartz', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
