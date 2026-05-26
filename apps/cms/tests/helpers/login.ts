/**
 * @module tests/helpers/login
 *
 * Playwright helper for authenticating as an admin user before E2E tests.
 *
 * Uses the Payload admin login form rather than an API token because E2E tests
 * validate the full UI flow, including the login page itself. Session state is
 * stored in the Playwright browser context and reused across pages in the same
 * test.
 */
import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

export interface LoginOptions {
  page: Page
  serverURL?: string
  user: {
    email: string
    password: string
  }
}

/**
 * Navigates to the Payload admin login page, submits credentials, and waits
 * for the admin dashboard to be fully rendered before returning.
 *
 * A 60-second timeout is used for both the email field visibility check and the
 * post-login URL transition because the admin panel's initial Next.js compilation
 * in dev mode can be slow, especially on CI.
 *
 * @throws If the login page is unreachable, the form fields are not found, or
 *         navigation to `/admin` does not complete within the timeout.
 */
export async function login({
  page,
  serverURL = 'http://localhost:3000',
  user,
}: LoginOptions): Promise<void> {
  await page.goto(`${serverURL}/admin/login`, {
    waitUntil: 'domcontentloaded',
  })

  const emailField = page.locator('#field-email')
  const passwordField = page.locator('#field-password')

  // Wait up to 60s for the login form — dev server cold-start can be slow.
  await expect(emailField).toBeVisible({
    timeout: 60000,
  })
  await emailField.fill(user.email)
  await passwordField.fill(user.password)
  await page.locator('button[type="submit"]').click()

  await page.waitForURL(`${serverURL}/admin`, {
    timeout: 60000,
  })

  // Verify the dashboard rendered successfully by checking for the Dashboard nav item.
  const dashboardArtifact = page.locator('span[title="Dashboard"]')
  await expect(dashboardArtifact).toBeVisible()
}
