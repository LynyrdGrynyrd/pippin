import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

test('a filtered pipeline exports and assigns exactly the selected rows, then undoes the assignment', async ({ page }) => {
  await page.goto('/pipeline?stage=development');
  const select = page.getByRole('checkbox', { name: 'Select all 2 shown projects' });
  await select.press('Space');
  await page.getByRole('checkbox', { name: 'Select Chemically Recycled PE Film Grade' }).press('Space');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export selected to CSV' }).click();
  const download = await downloading;
  const csv = await readFile((await download.path())!, 'utf8');
  expect(csv).toContain('Antimicrobial Masterbatch for Device Housings');
  expect(csv).not.toContain('Chemically Recycled PE Film Grade');
  expect(csv).not.toContain('Bio-Based Soft-Touch TPE');

  const assign = page.getByRole('button', { name: 'Assign people' });
  await assign.press('Enter');
  const review = page.getByRole('dialog', { name: 'Assign people' });
  await expect(review).toContainText('Antimicrobial Masterbatch for Device Housings');
  await expect(review).not.toContainText('Chemically Recycled PE Film Grade');
  await page.keyboard.press('Escape');
  await expect(assign).toBeFocused();
  await assign.press('Enter');
  const lead = review.getByRole('textbox', { name: 'New project lead' });
  await lead.fill('Morgan Test');
  await review.getByRole('button', { name: 'Update 1 project', exact: true }).click();
  await expect(select).toBeFocused();
  const search = page.getByPlaceholder('Search projects...');
  await search.fill('Morgan Test');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('No projects match your filters')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No projects match your filters')).toBeVisible();
});
