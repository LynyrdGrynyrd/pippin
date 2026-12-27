import { test, expect, type Page } from '@playwright/test';

const IDEA = 'Sorter-Detectable Black Colorant';

const ideaCard = (page: Page) =>
  page.getByRole('heading', { name: IDEA }).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]');

test('deleting a promoted project leaves its idea promoted, without a link', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  // Let the first-visit seed finish before using its ideas.
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Start Fresh' })).toBeVisible();

  await page.goto('/ideas');
  await ideaCard(page).getByRole('button', { name: 'Start Review' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Promote to Project' }).click();
  await expect(page.getByText('Idea promoted to pipeline')).toBeVisible();

  await ideaCard(page).getByRole('link', { name: 'View Project' }).click();
  await page.getByRole('button', { name: 'Edit project' }).click();
  await page.getByRole('button', { name: 'Delete Project' }).click();
  const confirm = page.getByRole('alertdialog');
  await confirm.getByLabel(/to confirm/).fill(IDEA);
  await confirm.getByRole('button', { name: 'Delete Project' }).click();
  await expect(page).toHaveURL(/\/pipeline$/);
  await expect(page.getByText('Project deleted')).toHaveCount(1);

  await page.goto('/ideas');
  await expect(ideaCard(page).getByText('Promoted')).toBeVisible();
  await expect(ideaCard(page).getByRole('link', { name: 'View Project' })).toHaveCount(0);
  await page.reload();
  await expect(ideaCard(page).getByText('Promoted')).toBeVisible();
  await expect(ideaCard(page).getByRole('link', { name: 'View Project' })).toHaveCount(0);
});

test('a phone keeps the exact triage score and handoff through Save Draft and promotion', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/ideas');
  await ideaCard(page).getByRole('button', { name: 'Start Review' }).click();
  const review = page.getByRole('dialog', { name: 'Review Idea' });
  await expect(review.getByText('Current score 6.9 of 10')).toBeVisible();
  await review.getByLabel('Reviewer Notes').fill('Run a trial in both plants.');
  await review.getByLabel('Project Lead').fill('Gil Chen');
  await review.getByLabel('Process Variant').click();
  await page.getByRole('option', { name: 'Lite' }).click();
  await review.getByLabel('Innovation Type').click();
  await page.getByRole('option', { name: 'Adjacent' }).click();
  await review.getByRole('button', { name: 'Save Draft' }).click();
  await expect(review).toBeHidden();
  await page.reload();
  await ideaCard(page).getByRole('button', { name: 'Continue Review' }).click();
  await expect(review.getByLabel('Project Lead')).toHaveValue('Gil Chen');
  await expect(review.getByLabel('Process Variant')).toHaveText('Lite');
  await expect(review.getByLabel('Innovation Type')).toHaveText('Adjacent');
  await review.getByRole('button', { name: 'Promote to Project' }).click();
  await ideaCard(page).getByRole('link', { name: 'View Project' }).click();
  const source = page.getByRole('region', { name: 'Idea handoff' });
  await expect(source).toContainText('Run a trial in both plants.');
  await expect(source).toContainText('Triage score 6.9 of 10');
  await source.getByRole('link', { name: IDEA }).click();
  await expect(ideaCard(page)).toBeInViewport();
});
