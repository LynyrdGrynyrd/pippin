import { test, expect } from '@playwright/test';

test('from the home page a keyboard user lands at the dashboard', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Open the dashboard' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeFocused();
  const review = page.getByRole('status').getByRole('link', { name: 'Review portfolio' });
  await expect(review).toBeVisible();
  const views = page.getByRole('navigation', { name: 'Dashboard views' });
  const operating = views.getByRole('link', { name: 'Operating' });
  await page.keyboard.press('Tab');
  await expect(operating).toBeFocused();
  await expect(operating).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Tab');
  await expect(views.getByRole('link', { name: 'Executive' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(review).toBeFocused();
});

test('a phone keeps a new project across Back and Forward without activating Undo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Open the dashboard' }).click();
  await page.getByRole('button', { name: 'Start Fresh' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Start fresh' }).click();
  const add = page.getByRole('status').getByRole('button', { name: 'Add Project' });
  await add.click();
  const dialog = page.getByRole('dialog', { name: 'New Project' });
  const fields = { 'Project Name': 'Plant pilot', 'Project Lead': 'Gil', Sponsor: 'Pat', Description: 'Check both plants.' };
  for (const [name, value] of Object.entries(fields)) await dialog.getByRole('textbox', { name }).fill(value);
  await expect(page.locator('[data-sonner-toast]').getByText('Undo')).toBeHidden();
  await dialog.getByRole('button', { name: 'Add Project' }).click({ trial: true });
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(dialog.or(add)).toBeVisible();
  if (!(await dialog.isVisible())) await add.click();
  for (const [name, value] of Object.entries(fields)) await expect(dialog.getByRole('textbox', { name })).toHaveValue(value);
  await dialog.getByRole('button', { name: 'Add Project' }).click();
  await expect(page.getByRole('heading', { name: 'Plant pilot', level: 1 })).toBeVisible();
});

test('an edit survives Back and Forward and stays private until saved', async ({ page }) => {
  await page.goto('/pipeline/proj-hffr-pa6/financials');
  await page.getByRole('navigation', { name: 'Project' }).getByRole('link', { name: 'Overview' }).click();
  const edit = page.getByRole('button', { name: 'Edit project' });
  await edit.click();
  const field = page.getByLabel('Description', { exact: true });
  await field.fill('Plan a second plant trial');
  await page.getByRole('navigation', { name: 'Project' }).getByRole('link', { name: 'Financials' }).click();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await page.goBack();
  await expect(page).toHaveURL(/\/financials$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/proj-hffr-pa6$/);
  await expect(field.or(edit)).toBeVisible();
  if (!(await field.isVisible())) await edit.click();
  await expect(field).toHaveValue('Plan a second plant trial');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await edit.click();
  await expect(field).not.toHaveValue('Plan a second plant trial');
});

for (const size of [{ width: 1280, height: 780 }, { width: 320, height: 200 }]) {
  test(`the first fields remain uncovered at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/pipeline/proj-hffr-pa6');
    await page.getByRole('button', { name: 'Edit project' }).click();
    await expect(page.getByLabel('Project Name')).toBeFocused();
    for (let i = 0; i < 10; i++) {
      await expect.poll(() => page.evaluate(() => {
        const control = document.activeElement;
        if (!(control instanceof HTMLElement) || !control.closest('[data-editing]')) return false;
        const box = control.getBoundingClientRect();
        return control.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      })).toBe(true);
      await page.keyboard.press('Tab');
    }
  });
}
