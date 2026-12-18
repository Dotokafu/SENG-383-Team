const { test, expect } = require('@playwright/test');

const PASSWORD = 'Password123!';

async function login(page, email, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

async function logout(page) {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
}

test('A wrong password or an unknown email gives the same generic error (FR-M1-02)', async ({
  page,
}) => {
  await test.step('wrong password for a real account', async () => {
    await login(page, 'parent1@example.com', 'WrongPassword1!');
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toHaveCount(0);
  });

  await test.step('unknown email gives exactly the same message, so it does not reveal which field was wrong', async () => {
    await login(page, 'nobody@example.com', PASSWORD);
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
    await expect(page).toHaveURL(/\/login$/);
  });

  await test.step('the correct password still works afterwards', async () => {
    await login(page, 'parent1@example.com');
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toBeVisible();
  });
});

test('Every role lands on its own screen (FR-M1-03)', async ({ page }) => {
  const roles = [
    { email: 'parent1@example.com', name: 'Ayse Demir', role: 'parent', heading: 'Parent dashboard', path: /\/parent$/ },
    { email: 'teacher1@example.com', name: 'Zeynep Arslan', role: 'specialist', heading: 'Your children', path: /\/specialist$/ },
    { email: 'child1@example.com', name: 'Deniz Demir', role: 'child', heading: 'My tasks', path: /\/child$/ },
  ];

  for (const item of roles) {
    await test.step(`${item.role} logs in and sees the ${item.role} screen`, async () => {
      await login(page, item.email);
      await expect(page.getByRole('heading', { name: item.heading })).toBeVisible();
      await expect(page).toHaveURL(item.path);
      // The header shows the name and the role that the server gave to this account.
      await expect(page.locator('header')).toContainText(`${item.name} (${item.role})`);
      await logout(page);
    });
  }
});

test('Screens are protected by login and by role (FR-M1-04)', async ({ page }) => {
  await test.step('without a login every screen redirects to the login page', async () => {
    for (const path of ['/parent', '/specialist', '/child']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    }
  });

  await test.step('a child who opens the parent or the specialist screen is sent back to the own screen', async () => {
    await login(page, 'child1@example.com');
    await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();

    for (const path of ['/parent', '/specialist']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/child$/);
      await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Your children' })).toHaveCount(0);
    }
    await logout(page);
  });

  await test.step('a parent who opens the child screen is sent back to the parent dashboard', async () => {
    await login(page, 'parent1@example.com');
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toBeVisible();
    await page.goto('/child');
    await expect(page).toHaveURL(/\/parent$/);
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toBeVisible();
  });

  await test.step('after logout the protected screen is closed again', async () => {
    await logout(page);
    await page.goto('/parent');
    await expect(page).toHaveURL(/\/login$/);
  });
});