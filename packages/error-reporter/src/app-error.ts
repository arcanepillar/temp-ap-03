/**
 * Structured application error with a machine-readable `code` and optional context.
 *
 * Prefer `AppError` over plain `Error` for any expected operational failure
 * (auth rejected, billing webhook invalid, store not found, etc.) because:
 * 1. The `code` is used by Sentry fingerprinting to group identical error kinds
 *    rather than fragmenting by stack trace (see `OPERATIONAL_CODES`).
 * 2. `context` captures the relevant domain state at the point of the error
 *    without relying on the caller to set Sentry scope manually.
 *
 * The message is prefixed with `[CODE]` so it is immediately identifiable in
 * log output even when Sentry is not configured.
 */
export class AppError extends Error {
  code: string
  context?: Record<string, unknown>

  constructor(code: string, message: string, context?: Record<string, unknown>) {
    super(`[${code}] ${message}`)
    this.name = 'AppError'
    this.code = code
    this.context = context
  }
}

/**
 * The set of `AppError` codes that represent expected operational failures.
 *
 * When `captureError` sees an `AppError` whose code is in this set, it overrides
 * Sentry's default stack-trace fingerprinting with `[code]` so all instances of
 * the same error type are grouped together regardless of where they were thrown.
 *
 * Only add codes for errors that are expected and actionable (e.g. a merchant
 * with an invalid token). Do NOT add codes for unexpected runtime failures such
 * as database connection errors — those should group by stack trace so distinct
 * failure sites are visible separately in Sentry.
 */
export const OPERATIONAL_CODES = new Set([
  'BC_AUTH_FAILED',
  'BC_TOKEN_MISSING',
  'BC_SIGNATURE_INVALID',
  'BILLING_WEBHOOK_INVALID',
  'PLAN_ENTITLEMENT_EXCEEDED',
  'PLATFORM_SYNC_FAILED',
  'STORE_NOT_FOUND',
  'INSTALL_NOT_FOUND',
])
