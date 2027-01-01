import { expect, test } from '@playwright/test';

test('keeps pinned projects and filtered views, then removes them @engines', async ({ page }) => {
  const open = () => page.getByRole('button', { name: 'My workspace' }).click();
  const menu = page.getByRole('dialog', { name: 'My workspace' });
  await page.goto('/pipeline?q=Laser&sort=ecv&dir=desc');
  await open();
  await menu.getByLabel('View name').fill('Laser development');
  await menu.getByRole('button', { name: 'Save view' }).click();
  await expect(menu.getByRole('link', { name: 'Laser development' })).toHaveAttribute('href', '/pipeline?q=Laser&sort=ecv&dir=desc');
  await page.keyboard.press('Escape');
  await page.goto('/pipeline/proj-hffr-pa6');
  await open();
  await menu.getByRole('button', { name: /^Pin Halogen/ }).click();
  await page.reload();
  await open();
  await menu.getByRole('button', { name: /^Unpin Halogen/ }).click();
  await menu.getByRole('link', { name: 'Laser development' }).click();
  await expect(page).toHaveURL(/pipeline\?q=Laser&sort=ecv&dir=desc/);
  await open();
  await menu.getByRole('button', { name: 'Remove Laser development' }).click();
  await expect(menu.getByText('View removed.')).toBeVisible();
});
