import { expect, test } from '@playwright/test';
import { collectErrors } from './page-errors';

test('a disputed development estimate requires a choice and links back to the imported sources after reload', async ({ page }) => {
  const errors: string[] = [];
  collectErrors(page, errors);
  await page.goto('/migration');
  await page.getByRole('button', { name: 'Try fictional files' }).click();
  const review = page.getByRole('button', { name: 'Review changes' });
  await expect(review).toBeDisabled();
  await page.getByRole('radio', { name: '$180,000' }).check();
  await review.click();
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
