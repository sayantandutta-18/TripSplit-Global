import { test, expect } from '@playwright/test';

test('register, create trip, add expense, see balances', async ({ page }) => {
  const uniqueEmail = `e2e-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}@example.com`;

  // 1. Register
  await page.goto('/register');
  await page.getByLabel('Name').fill('E2E User');
  await page.getByLabel('Email').fill(uniqueEmail);
  await page.getByLabel('Password').fill('Test1234');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'My trips' })).toBeVisible();

  // 2. Create trip
  await page.getByRole('link', { name: 'Create trip' }).click();
  await page.getByLabel('Trip name').fill('E2E Trip');
  await page.getByLabel('Base currency').fill('USD');
  await page.getByRole('button', { name: 'Create trip' }).click();

  await expect(page).toHaveURL(/\/groups\/[0-9a-fA-F]{24}$/);
  await expect(page.getByRole('heading', { name: 'E2E Trip' })).toBeVisible();

  // 3. Add expense on Expenses tab
  await page.getByRole('button', { name: 'Add expense' }).click();
  await page.getByLabel('Description').fill('Dinner');
  await page.getByLabel('Amount').fill('100.00');
  await page.getByLabel('Currency').fill('USD');
  await page.getByLabel('Paid by').selectOption({ label: 'E2E User' });
  await page.getByLabel('Split type').selectOption('equal');
  const participantCheckbox = page.getByRole('checkbox', { name: 'E2E User' });
  if (!(await participantCheckbox.isChecked())) {
    await participantCheckbox.check();
  }
  await page.getByRole('button', { name: 'Save expense' }).click();

  await expect(page.getByText('Dinner')).toBeVisible();

  // 4. Check Balances tab
  await page.getByRole('tab', { name: 'Balances' }).click();
  await expect(page.getByRole('heading', { name: 'Balances' })).toBeVisible();
  await expect(page.getByText('All settled up')).toBeVisible();
});
