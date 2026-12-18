const { test, expect } = require('@playwright/test');

const PASSWORD = 'Password123!';
const PARENT = 'parent1@example.com'; // parent of Deniz Demir
const CHILD = 'child1@example.com'; // Deniz Demir

// The demo data of Deniz: in the week of Monday 2026-10-26 six tasks are due and three of them are done.
const SEED_WEEK = '2026-10-26';
// No demo task is due in this week.
const EMPTY_WEEK = '2026-10-12';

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

// Clicks Prev or Next until the schedule (and with it the statistics) shows the wanted week.
async function goToWeek(page, monday) {
  const label = page.locator('#weekly-schedule .week-label');
  for (let i = 0; i < 120; i += 1) {
    const text = (await label.textContent()).replace('Week of ', '').trim();
    if (text === monday) return;
    await page.getByRole('button', { name: text > monday ? /Prev/ : /Next/ }).click();
    await expect(label).not.toHaveText(`Week of ${text}`);
  }
  throw new Error(`Could not reach the week of ${monday}`);
}

const card = (page) => page.getByTestId('weekly-stats-card');
const row = (page, name) => card(page).getByTestId('stats-row').filter({ hasText: name });

// Reads "done" and "assigned" of one row; a week without tasks counts as 0 of 0.
async function readCounts(page, name) {
  await expect(
    card(page).locator('[data-testid="stats-empty"], [data-testid="stats-row"]').first()
  ).toBeVisible();
  if (await card(page).getByTestId('stats-empty').isVisible()) return { done: 0, assigned: 0 };
  const text = await row(page, name).first().textContent();
  const match = text.match(/\((\d+)\/(\d+)\)/);
  return match ? { done: Number(match[1]), assigned: Number(match[2]) } : { done: 0, assigned: 0 };
}

test('The weekly statistics show the completion rate in total and by area (M7)', async ({
  page,
}) => {
  await test.step('a week with tasks shows the rate in total and for every development area (FR-M7-01, FR-M7-02)', async () => {
    await login(page, PARENT);
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toBeVisible();
    await goToWeek(page, SEED_WEEK);

    await expect(card(page)).toContainText(`Week of ${SEED_WEEK}`);
    await expect(row(page, 'All tasks')).toContainText('50% (3/6)');
    await expect(row(page, 'Language')).toContainText('100% (1/1)');
    await expect(row(page, 'Emotional')).toContainText('100% (1/1)');
    await expect(row(page, /self.?care/i)).toContainText('100% (1/1)');
    await expect(row(page, 'Motor')).toContainText('0% (0/1)');
    await expect(row(page, 'Social')).toContainText('0% (0/1)');
    await expect(row(page, 'Cognitive')).toContainText('0% (0/1)');
    await expect(card(page).getByRole('progressbar', { name: 'All tasks completion rate' })).toHaveAttribute(
      'aria-valuenow',
      '50'
    );
  });

  await test.step('a week without tasks shows "0 tasks" and no error (FR-M7-03)', async () => {
    await goToWeek(page, EMPTY_WEEK);
    await expect(card(page).getByTestId('stats-empty')).toHaveText('0 tasks were due this week.');
    await expect(card(page).getByTestId('stats-row')).toHaveCount(0);
    await expect(card(page).getByRole('alert')).toHaveCount(0);
  });

  const title = `E2E stats task ${Date.now()}`;
  let weekStart;
  let totalBefore;
  let socialBefore;

  await test.step('a new task raises the number of assigned tasks of its week and area', async () => {
    await page.getByRole('button', { name: 'Today' }).click();
    weekStart = (await page.locator('#weekly-schedule .week-label').textContent()).replace('Week of ', '').trim();
    await expect(card(page)).toContainText(`Week of ${weekStart}`);

    totalBefore = await readCounts(page, 'All tasks');
    socialBefore = await readCounts(page, 'Social');

    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Development area').selectOption('social');
    await page.getByLabel('Due date').fill(weekStart); // the Monday of the shown week
    await page.getByRole('button', { name: 'Assign task' }).click();
    await expect(page.getByRole('status')).toHaveText('Task assigned.');

    await expect
      .poll(async () => (await readCounts(page, 'All tasks')).assigned)
      .toBe(totalBefore.assigned + 1);
    await expect
      .poll(async () => (await readCounts(page, 'Social')).assigned)
      .toBe(socialBefore.assigned + 1);
    expect((await readCounts(page, 'All tasks')).done).toBe(totalBefore.done);
  });

  await test.step('the child does not see the statistics', async () => {
    await logout(page);
    await login(page, CHILD);
    await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();
    await expect(page.getByTestId('weekly-stats-card')).toHaveCount(0);
    await expect(page.getByText('Weekly statistics')).toHaveCount(0);

    // When the child marks the task as done, the rate of the parent goes up.
    await page.getByRole('button', { name: `Mark as done: ${title}` }).click();
    await expect(page.getByTestId('done-row').filter({ hasText: title })).toHaveCount(1);
  });

  await test.step('the parent sees the completed task in the rate', async () => {
    await logout(page);
    await login(page, PARENT);
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toBeVisible();
    await expect(card(page)).toContainText(`Week of ${weekStart}`);

    await expect
      .poll(async () => (await readCounts(page, 'All tasks')).done)
      .toBe(totalBefore.done + 1);
    await expect
      .poll(async () => (await readCounts(page, 'Social')).done)
      .toBe(socialBefore.done + 1);
    expect((await readCounts(page, 'All tasks')).assigned).toBe(totalBefore.assigned + 1);
  });
});