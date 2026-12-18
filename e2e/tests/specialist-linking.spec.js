const { test, expect } = require('@playwright/test');

const PASSWORD = 'Password123!';
const BACKEND_URL = 'http://localhost:3001';
const PARENT = 'parent1@example.com'; // parent of Deniz Demir
const NEW_SPECIALIST = 'specialist-unlinked@example.com'; // Burak Oz, not linked to anybody
const NO_CHILD_MESSAGE = 'No children are linked to your account yet.';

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

async function apiLogin(request, email) {
  const res = await request.post(`${BACKEND_URL}/api/auth/login`, {
    data: { email, password: PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).token;
}

test('Parent links and unlinks a specialist, and the access of the specialist follows the link', async ({
  page,
  request,
}) => {
  const burakRow = () => page.locator('tr').filter({ hasText: 'Burak Oz' });
  let childId;

  await test.step('a specialist who is not linked sees no child (FR-M2-06)', async () => {
    await login(page, NEW_SPECIALIST);
    await expect(page.getByRole('heading', { name: 'Your children' })).toBeVisible();
    await expect(page.getByText(NO_CHILD_MESSAGE)).toBeVisible();
    await expect(page.getByText('Deniz Demir')).toHaveCount(0);
    await logout(page);
  });

  await test.step('the parent sees the linked specialists of the child (FR-M2-03)', async () => {
    await login(page, PARENT);
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toBeVisible();
    await page.getByRole('link', { name: 'Manage linked specialists' }).click();

    await expect(page.getByRole('heading', { name: 'Linked specialists' })).toBeVisible();
    await expect(page.getByRole('row', { name: /Zeynep Arslan.*Teacher/ })).toHaveCount(1);
    await expect(page.getByRole('row', { name: /Can Yildiz.*Psychologist/ })).toHaveCount(1);
    await expect(burakRow()).toHaveCount(0);
  });

  await test.step('an email without a registered specialist is rejected and nothing is linked (FR-M2-02)', async () => {
    await page.getByLabel('Specialist email').fill('nobody@example.com');
    await page.getByRole('button', { name: 'Link specialist' }).click();

    await expect(page.getByRole('alert')).toHaveText('No registered specialist with this email');
    // Header row plus the two specialists that were linked before.
    await expect(page.getByRole('row')).toHaveCount(3);
  });

  await test.step('the parent links the specialist by email and type (FR-M2-01)', async () => {
    await page.getByLabel('Specialist email').fill(NEW_SPECIALIST);
    await page.getByLabel('Type').selectOption('special_education');
    await page.getByRole('button', { name: 'Link specialist' }).click();

    await expect(page.getByRole('status')).toHaveText('Burak Oz was linked to Deniz Demir.');
    await expect(burakRow()).toHaveCount(1);
    await expect(burakRow()).toContainText(NEW_SPECIALIST);
    await expect(burakRow()).toContainText('Special education teacher');

    // The same specialist cannot be linked twice.
    await page.getByLabel('Specialist email').fill(NEW_SPECIALIST);
    await page.getByRole('button', { name: 'Link specialist' }).click();
    await expect(page.getByRole('alert')).toHaveText('This specialist is already linked to the child');
    await expect(burakRow()).toHaveCount(1);
  });

  await test.step('the linked specialist now sees the child (FR-M2-06)', async () => {
    await logout(page);
    await login(page, NEW_SPECIALIST);
    await expect(page.getByRole('heading', { name: 'Your children' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Deniz Demir' })).toBeVisible();
    await expect(page.getByText(NO_CHILD_MESSAGE)).toHaveCount(0);
    await logout(page);
  });

  await test.step('the parent cancels the confirmation and the specialist stays linked (FR-M2-04)', async () => {
    await login(page, PARENT);
    await page.getByRole('link', { name: 'Manage linked specialists' }).click();

    await burakRow().getByRole('button', { name: 'Unlink' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Unlink specialist?' })).toBeVisible();
    await expect(dialog).toContainText('Burak Oz will lose access to the data of Deniz Demir at once.');

    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(burakRow()).toHaveCount(1);
  });

  await test.step('the parent confirms and the specialist is unlinked (FR-M2-04)', async () => {
    await burakRow().getByRole('button', { name: 'Unlink' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Unlink' }).click();

    await expect(page.getByRole('status')).toHaveText('Burak Oz was unlinked from Deniz Demir.');
    await expect(burakRow()).toHaveCount(0);
    await expect(page.getByRole('row', { name: /Zeynep Arslan/ })).toHaveCount(1);
    await expect(page.getByRole('row', { name: /Can Yildiz/ })).toHaveCount(1);
  });

  await test.step('the unlinked specialist sees no child and gets 403 from the API (FR-M2-05)', async () => {
    await logout(page);
    await login(page, NEW_SPECIALIST);
    await expect(page.getByText(NO_CHILD_MESSAGE)).toBeVisible();
    await expect(page.getByText('Deniz Demir')).toHaveCount(0);

    // The same must hold when the API is called directly.
    const parentToken = await apiLogin(request, PARENT);
    const children = await request.get(`${BACKEND_URL}/api/children`, {
      headers: { Authorization: `Bearer ${parentToken}` },
    });
    childId = (await children.json()).children[0].id;

    const specialistToken = await apiLogin(request, NEW_SPECIALIST);
    const headers = { Authorization: `Bearer ${specialistToken}` };
    for (const path of ['tasks', 'events', 'entries', 'documents']) {
      const res = await request.get(`${BACKEND_URL}/api/children/${childId}/${path}`, { headers });
      expect(res.status(), `GET ${path}`).toBe(403);
    }
  });
});