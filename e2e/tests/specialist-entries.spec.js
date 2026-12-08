const { test, expect } = require('@playwright/test');

const PASSWORD = 'Password123!';
const PARENT = 'parent1@example.com'; // parent of Deniz Demir
const SPECIALIST = 'teacher1@example.com'; // linked specialist for Deniz Demir
const CHILD = 'child1@example.com'; // Deniz Demir

async function login(page, email) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
}

async function logout(page) {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
}

test('Specialist adds and edits an entry, parent reads it, child cannot see it', async ({
  page,
}) => {
  const suffix = Date.now();
  const entryText = `E2E observation ${suffix}`;
  const editedText = `${entryText} (updated)`;
  const entryDate = '2026-12-01';

  await test.step('specialist adds an entry and sees it in the list without an edited mark', async () => {
    await login(page, SPECIALIST);
    await expect(page.getByRole('heading', { name: 'Your children' })).toBeVisible();

    const panel = page.locator('.entries-panel');
    await expect(panel.getByRole('heading', { name: 'Specialist entries' })).toBeVisible();
    await panel.getByLabel('Show entries for').selectOption({ label: 'Deniz Demir' });

    // An empty entry is rejected with an error message.
    await panel.getByRole('button', { name: 'Add entry' }).click();
    await expect(panel.getByRole('alert')).toContainText('Content is required');

    const form = panel.locator('.entry-form');
    await form.getByLabel('Date').fill(entryDate);
    await form.getByLabel('Observation').fill(entryText);
    await form.getByRole('button', { name: 'Add entry' }).click();

    const item = panel.locator('.entry-item').filter({ hasText: entryText });
    await expect(item).toHaveCount(1);
    await expect(item).toContainText(entryDate);
    await expect(item.locator('.entry-edited')).toHaveCount(0);
  });

  await test.step('specialist edits the entry and it is marked as edited', async () => {
    const panel = page.locator('.entries-panel');
    const item = panel.locator('.entry-item').filter({ hasText: entryText });
    await item.getByRole('button', { name: 'Edit' }).click();

    const editForm = panel.locator('.entry-list .entry-form');
    await expect(editForm).toBeVisible();
    await editForm.getByLabel('Observation').fill(editedText);
    await editForm.getByRole('button', { name: 'Save changes' }).click();

    const editedItem = panel.locator('.entry-item').filter({ hasText: editedText });
    await expect(editedItem).toHaveCount(1);
    await expect(editedItem.locator('.entry-edited')).toHaveText('Edited');
  });

  await test.step('parent reads the edited entry but cannot add or edit entries', async () => {
    await logout(page);
    await login(page, PARENT);
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toBeVisible();

    const panel = page.locator('.entries-panel');
    await expect(panel.getByRole('heading', { name: 'Specialist entries' })).toBeVisible();

    const item = panel.locator('.entry-item').filter({ hasText: editedText });
    await expect(item).toHaveCount(1);
    await expect(item.locator('.entry-edited')).toHaveText('Edited');

    await expect(panel.locator('.entry-form')).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Add entry' })).toHaveCount(0);
  });

  await test.step('child cannot see the entries', async () => {
    await logout(page);
    await login(page, CHILD);
    await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();

    await expect(page.locator('.entries-panel')).toHaveCount(0);
    await expect(page.getByText(editedText)).toHaveCount(0);
  });
});