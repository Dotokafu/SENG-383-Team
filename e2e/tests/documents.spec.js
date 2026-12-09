const fs = require('fs');
const { test, expect } = require('@playwright/test');

const PASSWORD = 'Password123!';
const PARENT = 'parent1@example.com'; // parent of Deniz Demir
const SPECIALIST = 'teacher1@example.com'; // linked specialist for Deniz Demir and Ela Kaya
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

// Clicks the download button of a document and returns the downloaded text.
async function downloadText(page, panel, fileName) {
  const downloadPromise = page.waitForEvent('download');
  await panel.getByRole('button', { name: `Download ${fileName}` }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(fileName);
  return fs.readFileSync(await download.path(), 'utf8');
}

test('Parent uploads a document, a specialist downloads it, the child cannot see it', async ({
  page,
}) => {
  const suffix = Date.now();
  const fileName = `e2e-report-${suffix}.pdf`;
  const fileText = `%PDF-1.4\nE2E document ${suffix}\n%%EOF\n`;

  await test.step('parent sees the Documents panel and a rejected file shows a message', async () => {
    await login(page, PARENT);
    await expect(page.getByRole('heading', { name: 'Parent dashboard' })).toBeVisible();

    const panel = page.locator('.documents-panel');
    await expect(panel.getByRole('heading', { name: 'Documents' })).toBeVisible();
    await expect(panel.locator('.document-table')).toHaveCount(0);

    // Uploading without a file is stopped in the browser.
    await panel.getByRole('button', { name: 'Upload document' }).click();
    await expect(panel.getByRole('alert')).toContainText('Choose a file first');

    // A text file is not accepted by the server (FR-M6-02).
    await panel.getByLabel(/^Document/).setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('just some text'),
    });
    await panel.getByRole('button', { name: 'Upload document' }).click();
    await expect(panel.getByRole('alert')).toContainText('Only PDF and image files');
    await expect(panel.locator('.document-table')).toHaveCount(0);
  });

  await test.step('parent uploads a PDF and sees it in the list with its details', async () => {
    const panel = page.locator('.documents-panel');
    await panel.getByLabel(/^Document/).setInputFiles({
      name: fileName,
      mimeType: 'application/pdf',
      buffer: Buffer.from(fileText),
    });
    await panel.getByRole('button', { name: 'Upload document' }).click();

    await expect(panel.getByRole('status')).toContainText(`${fileName} was uploaded`);
    const row = panel.locator('.document-table tbody tr').filter({ hasText: fileName });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('PDF');
    await expect(row).toContainText('Ayse Demir');
    await expect(row).toContainText(new Date().toLocaleDateString('en-CA'));
  });

  await test.step('parent downloads the same file back', async () => {
    const panel = page.locator('.documents-panel');
    expect(await downloadText(page, panel, fileName)).toBe(fileText);
  });

  await test.step('a linked specialist sees the document and downloads it', async () => {
    await logout(page);
    await login(page, SPECIALIST);
    await expect(page.getByRole('heading', { name: 'Your children' })).toBeVisible();

    const panel = page.locator('.documents-panel');
    await panel.getByLabel('Show documents for').selectOption({ label: 'Deniz Demir' });
    await expect(panel.locator('.document-table tbody tr').filter({ hasText: fileName })).toHaveCount(1);
    expect(await downloadText(page, panel, fileName)).toBe(fileText);

    // The document belongs to Deniz, so Ela's list does not show it.
    await panel.getByLabel('Show documents for').selectOption({ label: 'Ela Kaya' });
    await expect(panel.getByText('No documents yet.')).toBeVisible();
    await expect(panel.getByText(fileName)).toHaveCount(0);
  });

  await test.step('child cannot see the documents (FR-M6-05)', async () => {
    await logout(page);
    await login(page, CHILD);
    await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();

    await expect(page.locator('.documents-panel')).toHaveCount(0);
    await expect(page.getByText(fileName)).toHaveCount(0);
  });
});