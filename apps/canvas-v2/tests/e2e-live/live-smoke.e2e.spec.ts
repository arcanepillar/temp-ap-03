import { expect, type Page, test } from '@playwright/test';

const sessionCookie = process.env.CANVAS_V2_TEST_SESSION_COOKIE;
const liveBaseUrl = process.env.CANVAS_V2_LIVE_BASE_URL ?? 'http://127.0.0.1:3050';
const targetName = process.env.CANVAS_V2_LIVE_TARGET_NAME ?? 'test01';
const expectedStatus = process.env.CANVAS_V2_LIVE_EXPECT_STATUS ?? 'published';
const targetNamePattern = new RegExp(targetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

/**
 * Captures browser-side failures so live smoke timeouts point at the actual
 * app problem instead of only reporting a missing selector.
 */
function captureBrowserDiagnostics(page: Page) {
  const errors: string[] = [];

  page.on('pageerror', (error) => {
    errors.push(error.message);
  });

  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });

  return errors;
}

/**
 * Waits for the GrapesJS canvas and includes browser diagnostics when the live
 * app fails before the editor finishes booting.
 */
async function expectEditorReady(page: Page, errors: string[]) {
  try {
    await expect(page.locator('.gjs-cv-canvas')).toBeVisible({ timeout: 30_000 });
  } catch (error) {
    const bodyText = await page.locator('body').innerText().catch(() => '');
    throw new Error([
      'Live editor did not become ready.',
      `URL: ${page.url()}`,
      `Browser errors: ${errors.length ? errors.join(' | ') : 'none'}`,
      `Body: ${bodyText.slice(0, 1_500)}`,
      error instanceof Error ? error.message : String(error),
    ].join('\n'));
  }
}

/**
 * Live BigCommerce smoke test. It intentionally avoids writes; API publish
 * smoke is covered separately so this browser check can be run frequently
 * against a merchant test store without changing storefront content.
 */
test.describe('Canvas V2 live BigCommerce smoke', () => {
  test.skip(!sessionCookie, 'Set CANVAS_V2_TEST_SESSION_COOKIE to run the live BigCommerce smoke.');

  test.beforeEach(async ({ context }) => {
    await context.addCookies([{
      name: 'bc_app_session',
      sameSite: liveBaseUrl.startsWith('https:') ? 'None' : 'Lax',
      secure: liveBaseUrl.startsWith('https:'),
      url: liveBaseUrl,
      value: sessionCookie ?? '',
    }]);
  });

  test('opens live target browser, diagnostics, and editor shell', async ({ page }) => {
    const browserErrors = captureBrowserDiagnostics(page);

    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'BigCommerce Content' })).toBeVisible();
    await expect(page.getByText('Could not load BigCommerce content.')).toBeHidden();
    await expect(page.getByRole('button', { name: targetNamePattern })).toBeVisible();
    await expect(page.locator('.target-row').filter({ hasText: targetName }).locator('.target-row__status')).toHaveText(expectedStatus);

    await page.getByLabel('Canvas sections').getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByText('BigCommerce Readiness')).toBeVisible();
    await expect(page.getByText('Ready for BigCommerce smoke testing.')).toBeVisible();

    await page.getByRole('button', { name: 'Targets' }).click();
    await page.getByRole('button', { name: targetNamePattern }).click();
    await expectEditorReady(page, browserErrors);
    await expect(page.getByRole('button', { name: 'Save & Publish' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
  });
});
