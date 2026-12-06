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

test('Generate AI summary, verify AI-generated label and source links, and enforce role access', async ({
  page,
}) => {
  const suffix = Date.now();
  const eventTitle = `E2E summary event ${suffix}`;
  const taskTitle = `E2E summary task ${suffix}`;
  let parentSummaryText = '';

  await test.step('parent seeds current-week records, generates AI summary, verifies label, source links, and feedback', async () => {
    await login(page, PARENT);
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toBeVisible();

    const summaryCard = page.getByTestId('ai-summary-card');
    await expect(summaryCard).toBeVisible();

    const weekLabelText = await summaryCard.locator('.week-label').textContent();
    const weekMatch = weekLabelText && weekLabelText.match(/(\d{4}-\d{2}-\d{2})/);
    expect(weekMatch).not.toBeNull();
    const weekMonday = weekMatch[1];

    // Create a fresh event in the displayed week
    await page.getByRole('button', { name: 'Add event' }).click();
    const modal = page.getByRole('dialog');
    await modal.getByLabel('Title').fill(eventTitle);
    await modal.getByLabel('Date').fill(weekMonday);
    await modal.getByLabel('Start time').fill('10:00');
    await modal.getByLabel('End time').fill('11:00');
    await modal.getByRole('button', { name: 'Add event' }).click();

    await expect(modal).toHaveCount(0);
    await expect(page.locator('.event-card').filter({ hasText: eventTitle })).toBeVisible();

    // Assign a fresh task due in the displayed week
    const taskForm = page.locator('.task-form');
    await taskForm.getByLabel('Title').fill(taskTitle);
    await taskForm.getByLabel('Description').fill('Created by AI summary E2E test');
    await taskForm.getByLabel('Development area').selectOption('language');
    await taskForm.getByLabel('Due date').fill(weekMonday);
    await taskForm.getByRole('button', { name: 'Assign task' }).click();

    await expect(page.getByRole('status')).toHaveText('Task assigned.');
    await expect(page.getByTestId('task-row').filter({ hasText: taskTitle })).toHaveCount(1);

    // Generate AI summary
    await summaryCard.getByRole('button', { name: 'Generate summary' }).click();

    const badge = summaryCard.getByTestId('ai-generated-badge');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText('AI-generated');

    const summaryTextEl = summaryCard.getByTestId('ai-summary-text');
    await expect(summaryTextEl).toBeVisible();
    await expect(summaryTextEl).toContainText('Parent weekly update for Deniz Demir');
    await expect(summaryTextEl).toContainText(
      'does not make decisions, diagnoses, or treatment recommendations'
    );
    parentSummaryText = (await summaryTextEl.textContent()).trim();

    // Verify source record links and anchor navigation
    const sources = summaryCard.getByTestId('ai-summary-sources');
    await expect(sources).toBeVisible();

    const eventLink = sources.locator('.source-record-link', { hasText: eventTitle });
    await expect(eventLink).toBeVisible();
    const eventHref = await eventLink.getAttribute('href');
    expect(eventHref).toMatch(/^#event-\d+$/);
    await eventLink.click();
    await expect(page).toHaveURL(new RegExp(`${eventHref}$`));
    await expect(page.locator(eventHref)).toBeVisible();

    const taskLink = sources.locator('.source-record-link', { hasText: taskTitle });
    await expect(taskLink).toBeVisible();
    const taskHref = await taskLink.getAttribute('href');
    expect(taskHref).toMatch(/^#task-\d+$/);
    await taskLink.click();
    await expect(page).toHaveURL(new RegExp(`${taskHref}$`));
    await expect(page.locator(taskHref)).toBeVisible();

    // Submit helpful feedback
    const helpfulBtn = summaryCard.getByRole('button', { name: 'Helpful' });
    await helpfulBtn.click();
    await expect(helpfulBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(summaryCard.getByText('Marked as helpful')).toBeVisible();
  });

  await test.step('linked specialist generates a distinct specialist-perspective summary', async () => {
    await logout(page);
    await login(page, SPECIALIST);
    await expect(page.getByRole('heading', { name: 'Your children' })).toBeVisible();

    await page.getByLabel('Child').selectOption({ label: 'Deniz Demir' });

    const summaryCard = page.getByTestId('ai-summary-card');
    await expect(summaryCard).toBeVisible();
    await summaryCard.getByRole('button', { name: 'Generate summary' }).click();

    const badge = summaryCard.getByTestId('ai-generated-badge');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText('AI-generated');

    const summaryTextEl = summaryCard.getByTestId('ai-summary-text');
    await expect(summaryTextEl).toBeVisible();
    await expect(summaryTextEl).toContainText('Specialist weekly summary for Deniz Demir');
    const specialistSummaryText = (await summaryTextEl.textContent()).trim();
    expect(specialistSummaryText).not.toBe(parentSummaryText);

    const sources = summaryCard.getByTestId('ai-summary-sources');
    await expect(sources.locator('.source-record-link', { hasText: eventTitle })).toBeVisible();
    await expect(sources.locator('.source-record-link', { hasText: taskTitle })).toBeVisible();
  });

  await test.step('child role cannot see the AI Summary card', async () => {
    await logout(page);
    await login(page, CHILD);
    await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();
    await expect(page.getByTestId('ai-summary-card')).toHaveCount(0);
  });
});
