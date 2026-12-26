import { test, expect } from '@playwright/test';
import { contrastViolations } from './axe';

// One slim first-visit strip; the KPIs start within the first screen.
test.describe('First-visit strip', () => {
  // The spec's 200px leaves ~48px for the strip; its agreed content needs ~150px at 375 (710px once).
  test('at 375px the KPI row starts within 350px of the page top', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard');
    const kpis = page.locator('#tour-kpi-cards');
    await expect(kpis).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Sample data: Specialty Materials.' })).toBeVisible();
    const offset = await page.evaluate(() => {
      const main = document.querySelector('main');
      const row = document.getElementById('tour-kpi-cards');
      if (!main || !row) throw new Error('main or KPI row missing');
      return row.getBoundingClientRect().top - main.getBoundingClientRect().top;
    });
    expect(offset).toBeLessThanOrEqual(350);
  });

  test('at 1440px the strip is one line', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard');
    const strip = page.getByRole('status').filter({ hasText: 'Sample data: Specialty Materials.' });
    await expect(strip).toBeVisible();
    const box = await strip.boundingBox();
    expect(box?.height ?? Infinity).toBeLessThanOrEqual(48);
  });

  test('a new visitor can reach the gate agenda and funding request from the first phone screen', { tag: '@engines' }, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Open the dashboard' }).click();
    const review = page.getByRole('status').getByRole('link', { name: 'Review portfolio' });
    await expect(review).toBeInViewport({ ratio: 1 });
    await review.press('Enter');
    const agenda = page.getByRole('region', { name: 'Gate agenda (4)' });
    const film = agenda.getByRole('link', { name: /Chemically Recycled PE Film Grade/ });
    await expect(film).toBeInViewport();
    await film.click();
    await expect(page.getByRole('heading', { name: 'The Ask' })).toBeVisible();
    await expect(page.getByText('Money for Testing')).toBeVisible();
  });

  test('a returning visitor starts an empty portfolio with their own project on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard');
    await page.getByRole('button', { name: 'Start Fresh' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Start fresh' }).click();
    await expect(page.getByText('No projects yet.')).toBeVisible();
    await page.goto('/');
    await page.getByRole('link', { name: 'Open the dashboard' }).click();
    const actions = page.getByRole('status').filter({ hasText: 'No projects yet.' });
    await expect(actions).toBeVisible();
    await expect(actions.getByRole('button', { name: 'Dismiss' })).toHaveCount(0);
    await expect(actions.getByRole('button', { name: 'Take a Tour' })).toHaveCount(0);
    const add = actions.getByRole('button', { name: 'Add Project' });
    await add.click();
    const form = page.getByRole('dialog', { name: 'New Project' });
    await expect(form.getByRole('textbox', { name: 'Sponsor' })).toBeInViewport({ ratio: 1 });
    const submit = form.getByRole('button', { name: 'Add Project' });
    await expect(submit).toBeInViewport({ ratio: 1 });
    await form.getByRole('textbox', { name: 'Project Name' }).fill('Pilot plant');
    await form.getByRole('textbox', { name: 'Project Lead' }).fill('Alex');
    await form.getByRole('textbox', { name: 'Sponsor' }).fill('Pat');
    await form.getByRole('textbox', { name: 'Description' }).fill('Validate a pilot process.');
    await submit.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Pilot plant' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Pilot plant' })).toBeVisible();
    await page.goto('/dashboard');
    await expect(page.getByRole('link', { name: 'Open Projects 1' })).toBeVisible();
    await expect(page.getByText('Sample data: Specialty Materials.')).toHaveCount(0);
  });

  test('adding a project beside the sample makes the scope of Start Fresh explicit', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Open the dashboard' }).click();
    await expect(page.getByRole('button', { name: 'Start Fresh' })).toBeVisible();
    await page.goto('/pipeline');
    await page.getByRole('button', { name: 'Add Project' }).click();
    const project = page.getByRole('dialog');
    await project.getByPlaceholder('Project name').fill('My pilot plant');
    await project.getByPlaceholder('Lead name').fill('A. Lead');
    await project.getByPlaceholder('Sponsor name').fill('B. Sponsor');
    await project.getByPlaceholder('Project summary and objectives').fill('Validate the pilot process.');
    await project.getByRole('button', { name: 'Add Project' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'My pilot plant' })).toBeVisible();

    await page.goto('/dashboard');
    const strip = page.getByRole('status').filter({ hasText: 'Specialty Materials' });
    await expect(strip).toContainText('11 of 12 projects came from the Specialty Materials sample.');
    await expect(strip).toContainText('Start Fresh removes all projects and edits from this browser.');
    await strip.getByRole('button', { name: 'Start Fresh' }).click();
    const reset = page.getByRole('alertdialog');
    await expect(reset.getByText('This removes all projects, including any you added, imported or edited.')).toBeInViewport();
    await expect(reset.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(strip).toContainText('11 of 12 projects');
  });

  for (const theme of ['light', 'dark']) {
    test(`the strip passes contrast in the ${theme} theme`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
      await page.goto('/dashboard');
      const strip = page.getByRole('status').filter({ hasText: 'Sample data: Specialty Materials.' });
      await expect(strip).toBeVisible();
      await expect(page.locator('html')).toHaveClass(new RegExp(theme === 'dark' ? '\\bdark\\b' : '^(?!.*\\bdark\\b)'));
      await strip.evaluate((el) => el.setAttribute('data-axe-target', ''));
      expect(await contrastViolations(page, '[data-axe-target]')).toEqual([]);
    });
  }

  test('Dismiss hides the strip for good and hands focus to the heading', { tag: '@engines' }, async ({ page }) => {
    await page.goto('/dashboard');
    const strip = page.getByRole('status').filter({ hasText: 'Sample data: Specialty Materials.' });
    await strip.getByRole('button', { name: 'Dismiss' }).click();
    await expect(strip).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeFocused();
    await page.reload();
    await expect(page.locator('#tour-kpi-cards')).toBeVisible();
    await expect(page.getByText('Sample data: Specialty Materials.')).toHaveCount(0);
  });
});
