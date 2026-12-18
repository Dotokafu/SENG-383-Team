const { test, expect } = require('@playwright/test');

const PASSWORD = 'Password123!';
const PARENT = 'parent1@example.com'; // parent of Deniz Demir
const CHILD = 'child1@example.com'; // Deniz Demir

// The demo data has events in the week of Monday 2026-10-26.
const SEED_WEEK = '2026-10-26';
const EVENT_DATE = '2026-10-30'; // a Friday of that week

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

// Clicks Prev or Next until the schedule shows the wanted week.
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

function dayColumn(page, dayName) {
  return page
    .locator('.calendar-day-column')
    .filter({ has: page.locator('.day-name', { hasText: dayName }) });
}

test('Parent works with the weekly schedule and the child can only read it', async ({ page }) => {
  const title = `E2E event ${Date.now()}`;

  await test.step('the parent sees the events of a week in the right day columns (FR-M3-03)', async () => {
    await login(page, PARENT);
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toBeVisible();
    await goToWeek(page, SEED_WEEK);

    await expect(dayColumn(page, 'Mon')).toContainText('Math tutoring');
    await expect(dayColumn(page, 'Mon')).toContainText('16:00 - 17:00');
    await expect(dayColumn(page, 'Tue')).toContainText('Play session');
    await expect(dayColumn(page, 'Wed')).toContainText('Football practice');
    await expect(dayColumn(page, 'Thu')).toContainText('Reading club');
    await expect(dayColumn(page, 'Sat')).toContainText('Family visit');
    // The events of the other week are not in this week.
    await expect(page.locator('.event-card').filter({ hasText: 'Parent-teacher meeting' })).toHaveCount(0);
  });

  await test.step('the week can be changed with Prev and Next (FR-M3-03)', async () => {
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page.locator('#weekly-schedule .week-label')).toHaveText('Week of 2026-11-02');
    await expect(page.locator('.event-card').filter({ hasText: 'Parent-teacher meeting' })).toHaveCount(1);
    await expect(page.locator('.event-card').filter({ hasText: 'Math tutoring' })).toHaveCount(0);

    await page.getByRole('button', { name: /Prev/ }).click();
    await expect(page.locator('#weekly-schedule .week-label')).toHaveText(`Week of ${SEED_WEEK}`);
    await expect(page.locator('.event-card').filter({ hasText: 'Math tutoring' })).toHaveCount(1);
  });

  await test.step('an event without a title or with a wrong time order is rejected with a message (FR-M3-02)', async () => {
    await page.getByRole('button', { name: 'Add event', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // A title with only spaces passes the browser check but not the server check.
    await dialog.getByLabel('Title').fill('   ');
    await dialog.getByLabel('Date').fill(EVENT_DATE);
    await dialog.getByRole('button', { name: 'Add event' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Title is required');

    await dialog.getByLabel('Title').fill(title);
    await dialog.getByLabel('Start time').fill('10:00');
    await dialog.getByLabel('End time').fill('09:00');
    await dialog.getByRole('button', { name: 'Add event' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('End time must be after the start time');

    // Nothing was saved by the two rejected requests.
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.event-card').filter({ hasText: title })).toHaveCount(0);
  });

  await test.step('the parent adds an event and it appears on the right day (FR-M3-01)', async () => {
    await page.getByRole('button', { name: 'Add event', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title').fill(title);
    await dialog.getByLabel('Date').fill(EVENT_DATE);
    await dialog.getByLabel('Start time').fill('10:00');
    await dialog.getByLabel('End time').fill('11:30');
    await dialog.getByRole('button', { name: 'Add event' }).click();
    await expect(dialog).toHaveCount(0);

    const card = dayColumn(page, 'Fri').locator('.event-card').filter({ hasText: title });
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('10:00 - 11:30');
    await expect(card).toContainText('Ayse Demir');

    // The event is stored on the server, not only shown on the screen.
    await page.reload();
    await goToWeek(page, SEED_WEEK);
    await expect(dayColumn(page, 'Fri').locator('.event-card').filter({ hasText: title })).toHaveCount(1);
  });

  await test.step('the child sees the events but has no way to add one (FR-M3-04)', async () => {
    await logout(page);
    await login(page, CHILD);
    await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Upcoming Events' })).toBeVisible();

    await page.getByLabel('Show past events').check();
    await expect(page.getByTestId('child-event-item').filter({ hasText: title })).toHaveCount(1);
    await expect(page.getByTestId('child-event-item').filter({ hasText: 'Math tutoring' })).toHaveCount(1);

    await expect(page.getByRole('button', { name: /Add event/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Schedule' })).toHaveCount(0);
  });
});