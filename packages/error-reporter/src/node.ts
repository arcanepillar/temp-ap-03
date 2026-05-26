/**
 * @module @arcane/error-reporter/node
 * Sentry error reporter adapter for Node.js services (e.g. Platform API on Railway).
 *
 * Use this entry point in non-Next.js Node.js servers.
 * For Next.js apps, use `next-server` (server components) or `next-client` (browser).
 * For Cloudflare Workers, use `cloudflare`.
 */
import * as Sentry from '@sentry/node'
import type { ErrorContext, ErrorReporterConfig } from './types'
import { AppError, OPERATIONAL_CODES } from './app-error'
import { scrubEvent } from './scrub'

export type { ErrorContext, ErrorReporterConfig }
export { AppError, OPERATIONAL_CODES }

/**
 * Initialises the Sentry Node SDK.
 *
 * Call once at server startup (e.g. `src/index.ts` before creating the Hono app).
 * `beforeSend: scrubEvent` strips PII and secrets from events before transmission.
 * `sendDefaultPii: false` is an additional safeguard against accidental PII capture.
 */
export function initErrorReporter(config: ErrorReporterConfig): void {
  Sentry.init({
    dsn: config.dsn,
    environment: config.environment,
    release: config.release,
    tracesSampleRate: config.tracesSampleRate ?? 0.05,
    sendDefaultPii: false,
    beforeSend: scrubEvent,
  })
}

/**
 * Applies structured `ErrorContext` as Sentry scope tags.
 *
 * Tags are indexed and searchable in Sentry, making it possible to filter all
 * errors for a specific store hash, app slug, or request ID across releases.
 */
function applyContext(scope: Sentry.Scope, ctx: ErrorContext): void {
  if (ctx.storeHash) scope.setTag('store_hash', ctx.storeHash)
  if (ctx.appSlug) scope.setTag('app_slug', ctx.appSlug)
  if (ctx.requestId) scope.setTag('request_id', ctx.requestId)
  if (ctx.planTier) scope.setTag('plan_tier', ctx.planTier)
  if (ctx.operation) scope.setTag('operation', ctx.operation)
  if (ctx.tags) {
    for (const [k, v] of Object.entries(ctx.tags)) scope.setTag(k, v)
  }
}

/**
 * Captures an error in Sentry with optional structured context.
 *
 * When the error is an `AppError` whose code is in `OPERATIONAL_CODES`, the
 * Sentry fingerprint is set to `[code]` so all instances are grouped together
 * regardless of call site.
 */
export function captureError(err: unknown, ctx?: ErrorContext): void {
  Sentry.withScope((scope) => {
    if (ctx) applyContext(scope, ctx)
    if (err instanceof AppError) {
      scope.setTag('error_code', err.code)
      if (OPERATIONAL_CODES.has(err.code)) {
        scope.setFingerprint([err.code])
      }
    }
    Sentry.captureException(err)
  })
}

/**
 * Captures a free-form message in Sentry (e.g. a billing reconciliation warning
 * that is not an exception but should create a Sentry issue).
 */
export function captureMessage(msg: string, ctx?: ErrorContext): void {
  Sentry.withScope((scope) => {
    if (ctx) applyContext(scope, ctx)
    Sentry.captureMessage(msg)
  })
}

/**
 * Runs `fn` inside a Sentry scope enriched with the given context.
 *
 * Useful when a block of code will emit multiple captures that should all
 * share the same tags without requiring callers to pass context individually.
 */
export function withErrorScope(ctx: ErrorContext, fn: () => void): void {
  Sentry.withScope((scope) => {
    applyContext(scope, ctx)
    fn()
  })
}

/**
 * Flushes the Sentry event queue and shuts down the SDK.
 *
 * Call on SIGTERM before the process exits so in-flight events are not lost.
 * The 2-second timeout prevents the graceful shutdown from hanging indefinitely
 * if the Sentry ingestion endpoint is unavailable.
 */
export async function shutdown(): Promise<void> {
  await Sentry.close(2000)
}
