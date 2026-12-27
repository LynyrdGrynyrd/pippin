import { test, expect } from '@playwright/test';

test.describe('Scenarios page', () => {
  test.beforeEach(async ({ page }) => {
    // Seed demo data by visiting home first
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.goto('/scenarios');
    await page.waitForSelector('#scenario-name', { timeout: 15000 });
  });

  test('renders scenario name input and project checklist', async ({ page }) => {
    await expect(page.locator('#scenario-name')).toBeVisible();
    // There should be at least one project checkbox
    const checkboxes = page.getByRole('checkbox');
    await expect(checkboxes.first()).toBeVisible();
  });

  test('metrics section is present', async ({ page }) => {
    await expect(
      page.getByText(/ECV|Portfolio|Total Resources|NPVI/i).first()
    ).toBeVisible({ timeout: 8000 });
  });

  test('toggling a project off updates the checklist state', async ({ page }) => {
    // Find the first checked checkbox and record its id so we can re-locate it
    const firstChecked = page.getByRole('checkbox', { checked: true }).first();
    await expect(firstChecked).toBeVisible();
    const projectId = await firstChecked.getAttribute('id');
    await firstChecked.click();
    // Re-locate by id — Radix Checkbox uses data-state attribute
    const sameCheckbox = page.locator(`#${projectId}`);
    await expect(sameCheckbox).toHaveAttribute('data-state', 'unchecked', { timeout: 5000 });
  });

  test('a budget run leaves out the project that loses money, says why, undoes, and stores nothing until Save', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (error) => errors.push(error.message));
    const PIGMENT = 'Strain-Indicating Pigment System';
    const pigment = page.getByRole('checkbox', { name: new RegExp(`^${PIGMENT}`) });
    const all = await page.getByRole('checkbox').count();
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(all);
    // One optimizer: one budget field, one Run.
    await expect(page.getByRole('button', { name: 'Run' })).toHaveCount(1);
    await page.getByRole('button', { name: 'Run' }).click();
    await expect(page.getByText('Enter a budget above $0.')).toBeVisible();
    await expect(page.getByLabel('Budget ($)')).toBeFocused();

    // Enough for every project worth funding, and more than twice what the pigment asks for.
    await page.getByLabel('Budget ($)').fill('20000000');
    await page.getByRole('button', { name: 'Run' }).dblclick();
    const result = page.getByRole('status').filter({ hasText: /^Funds \d+ of \d+ projects for \$[\d,]+ of the \$20,000,000 budget\./ });
    await expect(result).toBeVisible();
    await expect(result.getByRole('term').filter({ hasText: 'Worth $0 or less:' }).locator('xpath=following-sibling::dd')).toHaveText(PIGMENT);
    await expect(pigment).not.toBeChecked();
    await expect(page.getByText(/^\d+% of the \$20\.0M budget$/)).toBeVisible();
    const hold = page.getByRole('list', { name: 'Hold' });
    await expect(hold).toContainText(PIGMENT);
    // No budget says anything about a project nobody can value yet.
    const early = 'Laser-Marking Additive for Dark Polymers';
    await expect(hold).not.toContainText(early);
    await expect(page.getByRole('list', { name: 'Not valued yet' }).getByRole('listitem').filter({ hasText: early })).toContainText('Too early at Gate 1');
    await expect(page.getByRole('link', { name: `Gate 1 review: ${early}` })).toBeVisible();

    await result.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(all);
    await expect(page.getByRole('button', { name: 'Run' })).toBeFocused();

    // A run is a draft: a reload is back where the page starts.
    await page.getByRole('button', { name: 'Run' }).click();
    await expect(pigment).not.toBeChecked();
    await page.reload();
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(all);

    // Saved, it comes back, and its decisions lead to the gate review.
    await page.getByLabel('Budget ($)').fill('20000000');
    await page.getByRole('button', { name: 'Run' }).click();
    await page.locator('#scenario-name').fill('Within 20M');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.reload();
    await page.getByRole('combobox', { name: 'Load saved scenario' }).click();
    await page.getByRole('option', { name: 'Within 20M' }).click();
    await expect(pigment).not.toBeChecked();
    await hold.getByRole('link', { name: `Gate 3 review: ${PIGMENT}` }).click();
    await expect(page.getByRole('heading', { level: 1, name: PIGMENT })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Record the Gate 3 decision' })).toBeInViewport();
    expect(errors).toEqual([]);
  });

  test('the exact method finds the same or more ECV, and a budget too small says so', async ({ page }) => {
    await page.getByRole('combobox', { name: 'Method' }).click();
    await page.getByRole('option', { name: 'Highest total ECV (exact)' }).click();
    await page.getByLabel('Budget ($)').fill('5000000');
    await page.getByRole('button', { name: 'Run' }).click();
    await expect(page.getByText(/more ECV than ranking by PI\.$|Ranking by PI reaches the same ECV\.$/)).toBeVisible();
    await page.getByLabel('Budget ($)').fill('100');
    await page.getByRole('button', { name: 'Run' }).click();
    await expect(page.getByText(/^Nothing fits \$100: the cheapest project worth funding costs \$[\d,]+\.$/)).toBeVisible();
  });

  test('one dollar changes the exact selection, and the saved run reopens at the right budget', { tag: '@engines' }, async ({ page }) => {
    const budget = page.getByLabel('Budget ($)');
    const method = page.getByRole('combobox', { name: 'Method' });
    const run = page.getByRole('button', { name: 'Run' });
    const film = 'Chemically Recycled PE Film Grade';
    const funded = page.getByRole('list', { name: 'Fund' });
    await budget.fill('4539999');
    await method.click();
    await page.getByRole('option', { name: 'Highest total ECV (exact)' }).click();
    await expect(method).toHaveText('Highest total ECV (exact)');
    await expect(budget).toHaveValue('4,539,999');
    await run.click();
    await expect(page.getByText(/\$4,090,000 of the \$4,539,999 budget/)).toBeVisible();
    await expect(funded).not.toContainText(film);
    await budget.fill('4540000');
    await run.click();
    await expect(page.getByText(/\$4,540,000 of the \$4,540,000 budget/)).toBeVisible();
    const row = funded.getByRole('listitem').filter({ hasText: film });
    await expect(row).toContainText('Red Flag now');
    await page.locator('#scenario-name').fill('Committee');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Scenario "Committee" saved.')).toBeVisible();
    await page.reload();
    await page.getByRole('combobox', { name: 'Load saved scenario' }).click();
    await page.getByRole('option', { name: 'Committee' }).click();
    await expect(budget).toHaveValue('4,540,000');
    await expect(method).toHaveText('Highest total ECV (exact)');
    await expect(row).toContainText('Red Flag now');
    await expect(page.getByText(/Current cost/)).toContainText('$0 left');
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  });

  test('compares a swap at the budget boundary and saves both options independently', { tag: '@engines' }, async ({ page }) => {
    const budget = page.getByLabel('Budget ($)');
    const run = page.getByRole('button', { name: 'Run' });
    await budget.fill('4539999.99');
    await page.getByRole('combobox', { name: 'Method' }).click();
    await page.getByRole('option', { name: 'Highest total ECV (exact)' }).click();
    await expect(budget).toHaveValue('4,539,999.99');
    await run.click();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await page.locator('#scenario-name').fill('Original');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Scenario "Original" saved.')).toBeVisible();
    await budget.fill('4540000');
    await run.click();
    await expect(page.getByText(/\$4,540,000 of the \$4,540,000 budget/)).toBeVisible();
    await page.getByRole('button', { name: 'Compare scenarios' }).click();
    const comparison = page.getByRole('region', { name: 'Selection changes' });
    const source = comparison.getByRole('combobox', { name: 'Compare with' });
    await expect(source).toHaveText('Previous run');
    await expect(comparison).toContainText('+$450,000');
    await expect(comparison).toContainText('+$1,365,886.79');
    await expect(comparison.getByRole('list', { name: 'Added' })).toContainText(/Chemically Recycled PE Film Grade.*Red Flag/);
    await expect(comparison.getByRole('list', { name: 'Removed' })).toContainText('Antimicrobial Masterbatch');
    await source.click();
    await page.getByRole('option', { name: 'Original' }).click();
    await page.getByRole('button', { name: 'Save a copy' }).click();
    await page.getByRole('textbox', { name: 'Copy name' }).fill('Alternative');
    await page.getByRole('button', { name: 'Save copy' }).click();
    await expect(page.getByText('Scenario "Alternative" saved.')).toBeVisible();
    await expect(source).toHaveText('Original');
    await page.reload();
    for (const [name, amount] of [['Original', '4,539,999.99'], ['Alternative', '4,540,000']] as const) {
      await page.getByRole('combobox', { name: 'Load saved scenario' }).click();
      await page.getByRole('option', { name }).click();
      await expect(budget).toHaveValue(amount);
    }
    await page.setViewportSize({ width: 320, height: 700 });
    await page.getByRole('button', { name: 'Compare scenarios' }).click();
    await expect(source).toBeInViewport();
    await source.click();
    await page.getByRole('option', { name: 'Original' }).click();
    await expect(comparison).toContainText('+$450,000');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test('saving a scenario shows it in the Load scenario dropdown', async ({ page }) => {
    await page.locator('#scenario-name').fill('Test Scenario E2E');
    await page.getByRole('button', { name: /^save$/i }).click();
    await expect(page.getByRole('combobox', { name: /load saved scenario/i })).toBeVisible({ timeout: 5000 });
  });

  test('Undo after a budget run survives a reload, whether the run was saved or not', async ({ page }) => {
    const pigment = page.getByRole('checkbox', { name: /^Strain-Indicating Pigment System/ });
    const converter = page.getByRole('checkbox', { name: /^Chemically Recycled PE Film Grade/ });
    // The user's own selection: a run would swap the two.
    const isMyOwn = async () => {
      await expect(pigment).toBeChecked();
      await expect(converter).not.toBeChecked();
    };
    const reopen = async () => {
      await page.reload();
      await page.getByRole('combobox', { name: 'Load saved scenario' }).click();
      await page.getByRole('option', { name: 'My pick' }).click();
      await expect(page.locator('#scenario-name')).toHaveValue('My pick');
    };
    const run = async () => {
      await page.getByLabel('Budget ($)').fill('20000000');
      await page.getByRole('button', { name: 'Run' }).click();
      await expect(pigment).not.toBeChecked();
      await expect(converter).toBeChecked();
    };
    const undo = () => page.getByRole('button', { name: 'Undo' }).click();
    await converter.click();
    await page.locator('#scenario-name').fill('My pick');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Scenario "My pick" saved.')).toBeVisible();

    await run();
    await undo();
    await isMyOwn();
    await reopen();
    await isMyOwn();

    // A run already stored is undone on screen, and in storage with the next Update.
    await run();
    await page.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText('Scenario "My pick" updated.')).toHaveCount(1);
    await undo();
    await isMyOwn();
    await page.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText('Scenario "My pick" updated.')).toHaveCount(2);
    await reopen();
    await isMyOwn();
  });

  test('an edit and a delete of a scenario survive a reload', async ({ page }) => {
    const load = page.getByRole('combobox', { name: 'Load saved scenario' });
    const open = async (name: string) => {
      await load.click();
      await page.getByRole('option', { name }).click();
      await expect(page.locator('#scenario-name')).toHaveValue(name);
    };
    await page.locator('#scenario-name').fill('Budget cut');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Scenario "Budget cut" saved.')).toBeVisible();

    await page.locator('#scenario-name').fill('Deeper cut');
    await page.getByRole('button', { name: 'None' }).click();
    await page.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText('Scenario "Deeper cut" updated.')).toBeVisible();
    await page.reload();
    await open('Deeper cut');
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete Scenario' }).click();
    await expect(page.getByText('Scenario "Deeper cut" deleted.')).toBeVisible();
    await page.reload();
    await expect(page.locator('#scenario-name')).toBeVisible();
    await expect(load).toHaveCount(0);
  });

  test('keeps funding rules on the original through reload, manual copy and print', async ({ page }) => {
    const film = 'Chemically Recycled PE Film Grade';
    const chosen = page.getByRole('checkbox', { name: /^Chemically Recycled PE Film Grade/ });
    const hold = page.getByRole('button', { name: /Exclude projects on hold/ });
    const loadOriginal = async () => {
      await page.getByRole('combobox', { name: 'Load saved scenario' }).click();
      await page.getByRole('option', { name: 'Fund film', exact: true }).click();
      await expect(hold).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByLabel('Budget ($)')).toHaveValue('5,900,000');
      await expect(chosen).toBeChecked();
    };
    await hold.click();
    await page.getByRole('button', { name: 'Add funding rule' }).click();
    await page.getByRole('combobox', { name: 'Project', exact: true }).click();
    await page.getByRole('option', { name: film }).click();
    await page.getByRole('button', { name: 'Add rule' }).click();
    await page.getByLabel('Budget ($)').fill('5900000');
    await page.getByRole('button', { name: 'Run' }).click();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await page.getByLabel('Scenario name').fill('Fund film');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Scenario "Fund film" saved.')).toBeVisible();
    await page.reload();
    await loadOriginal();
    await chosen.click();
    await expect(page.getByRole('button', { name: 'Update' })).toBeDisabled();
    await page.getByRole('button', { name: 'Save a manual copy' }).click();
    await page.getByRole('button', { name: 'Save copy' }).click();
    await expect(page.getByText('Scenario "Fund film (copy)" saved.')).toBeVisible();
    await loadOriginal();
    await page.getByRole('button', { name: 'Compare scenarios' }).click();
    await page.getByRole('combobox', { name: 'Compare with' }).click();
    await page.getByRole('option', { name: 'Fund film (copy)' }).click();
    await page.getByRole('button', { name: 'Funding brief' }).click();
    await page.emulateMedia({ media: 'print' });
    const panel = page.getByRole('region', { name: 'Selection changes' });
    await expect(panel).toContainText('Must fund ' + film);
    await expect(panel).toContainText('Break-even');
    await expect(page.getByRole('button', { name: 'Print brief' })).toHaveCount(0);
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 320, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.getByRole('button', { name: 'Back to scenario' }).click();
    await expect(chosen).toBeChecked();
  });
});
