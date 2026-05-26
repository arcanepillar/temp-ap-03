/**
 * @module @arcane/error-reporter/next-server
 * Sentry error reporter adapter for Next.js server-side code (RSC, route handlers, middleware).
 *
 * Use this entry point inside `instrumentation.ts` > `register()` when
 * `process.env.NEXT_RUNTIME === 'nodejs'`. Check the runtime guard because
 * `instrumentation.ts` runs in both Node.js and Edge runtimes; this adapter
 * depends on `@sentry/nextjs` APIs that are only available in Node.js.
 *
 * For browser-side capture, use `next-client`.
 */
import * as Sentry from '@sentry/nextjs'
import type { ErrorContext, ErrorReporterConfig } from './types'
import { AppError, OPERATIONAL_CODES } from './app-error'
import { scrubEvent } from './scrub'

export type { ErrorContext, ErrorReporterConfig }
export { AppError, OPERATIONAL_CODES }

/**
 * Initialises the Sentry Next.js SDK for server-side error capture.
 *
 * `beforeSend: scrubEvent` strips auth headers, cookies, and request bodies
 * on sensitive routes before the event reaches Sentry's ingestion endpoint.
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
 * Applies structured `ErrorContext` as Sentry scope tags on the server side.
 * Tags are indexed and searchable, enabling per-store and per-request filtering in Sentry.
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
 * Operational `AppError` codes use code-based fingerprinting to group issues by type.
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

/** Captures a non-exception message in Sentry with optional structured context. */
export function captureMessage(msg: string, ctx?: ErrorContext): void {
  Sentry.withScope((scope) => {
    if (ctx) applyContext(scope, ctx)
    Sentry.captureMessage(msg)
  })
}

/**
 * Runs `fn` inside a Sentry scope enriched with the given context.
 * All captures within `fn` inherit the applied tags.
 */
export function withErrorScope(ctx: ErrorContext, fn: () => void): void {
  Sentry.withScope((scope) => {
    applyContext(scope, ctx)
    fn()
  })
}

/**
 * Flushes in-flight Sentry events before the Next.js server process shuts down.
 * The 2-second timeout prevents the drain from blocking a Railway rolling deploy.
 */
export async function shutdown(): Promise<void> {
  await Sentry.close(2000)
}
