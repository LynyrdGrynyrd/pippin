import { expect, test } from '@playwright/test';

test('after dismissal the first phone screen still opens the meeting at the first flagged project', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Dismiss', exact: true }).press('Enter');
  const start = page.getByRole('link', { name: 'Start meeting' });
  await expect(start).toBeInViewport({ ratio: 1 });
  const queue = page.getByRole('list', { name: 'Projects to review' });
  const firstSheet = queue.getByRole('link', { name: /^Gate \d+ sheet$/ }).first();
  await expect(firstSheet).toHaveAccessibleDescription('Chemically Recycled PE Film Grade');
  const href = await firstSheet.getAttribute('href');
  await start.press('Enter');
  await expect(page).toHaveURL(/\/portfolio\/review\?meeting=1$/);
  await expect(page.getByRole('navigation', { name: 'Meeting agenda' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Gate sheet', exact: true })).toHaveAttribute('href', href!);
});

test('a risk outside the top five still tells the team its review is overdue', async ({ page }) => {
  await page.goto('/pipeline/proj-bio-tpe');
  // The sample already has three more severe risks. The last one added here falls below the five.
  for (const [title, level] of [['Supply delay', 'High'], ['Plant shutdown', 'High'], ['Packaging approval', 'Low']] as const) {
    await page.getByRole('button', { name: 'Add risk' }).click();
    const form = page.getByRole('form', { name: 'Add risk' });
    await form.getByLabel('Risk', { exact: true }).fill(title);
    await form.getByRole('combobox', { name: 'Category' }).click();
    await page.getByRole('option', { name: 'Supply' }).click();
    for (const rating of ['Likelihood', 'Impact']) {
      await form.getByRole('group', { name: rating }).getByRole('button', { name: level }).click();
    }
    if (level === 'Low') await form.getByLabel('Review date').fill('2025-03-12');
    await form.getByRole('button', { name: 'Add risk' }).click();
    await expect(form).toBeHidden();
  }

  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/dashboard');
  const toggle = page.getByRole('button', { name: /1 more open risk.*1 overdue/ });
  await expect(toggle).toBeVisible();
  await toggle.press('Enter');
  const rest = page.getByRole('list', { name: 'More open risks' });
  await expect(rest).toContainText('Packaging approval');
  await expect(rest).toContainText('Review due Mar 12, 2025 · Overdue');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.emulateMedia({ media: 'print' });
  await expect(toggle).toBeHidden();
  await expect(rest).toBeHidden();
  await expect(page.getByText('1 overdue', { exact: true }).filter({ visible: true })).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await rest.getByRole('link', { name: 'Bio-Based Soft-Touch TPE' }).click();
  await expect(page.getByRole('list', { name: 'Risks', exact: true })).toContainText('Packaging approval');
});
