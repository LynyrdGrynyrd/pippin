import { expect, test } from '@playwright/test';

for (const path of ['/pipeline/proj-hffr-pa6', '/pipeline/proj-hffr-pa6/one-pager']) {
  test(`${path} fits a phone at 200% text size`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(path);
    const nav = page.getByRole('navigation', { name: 'Project' });
    await expect(nav).toBeVisible();
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    const links = nav.getByRole('link');
    await expect(links).toHaveCount(4);
    expect(await links.evaluateAll((items) => items.every((el) => {
      const { left, right } = el.getBoundingClientRect();
      return left >= 0 && right <= window.innerWidth;
    }))).toBe(true);

    if (path.endsWith('/one-pager')) {
      // Wide tables can scroll independently with a keyboard.
      for (const name of ['Customer qualification table', 'Risk table']) {
        const table = page.getByRole('region', { name });
        await table.focus();
        await expect(table).toBeFocused();
        await page.keyboard.press('ArrowRight');
        await expect.poll(() => table.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
      }
    } else {
      const action = page.getByRole('button', { name: 'Record the Gate 5 decision' });
      await expect(action).toBeVisible();
      expect(await action.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  });
}
