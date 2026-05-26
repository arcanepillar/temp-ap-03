'use client'

/**
 * @module @arcane/error-reporter/next-client
 * Sentry error reporter adapter for Next.js browser-side code.
 *
 * Use this entry point inside `instrumentation-client.ts` which Next.js
 * executes once per page load in the browser. Do not call `initErrorReporter`
 * more than once — duplicate calls reinitialise the Sentry SDK and may cause
 * duplicate event reporting.
 *
 * For server-side capture (RSC, route handlers), use `next-server`.
 */
import * as Sentry from '@sentry/nextjs'
import type { ErrorContext, ErrorReporterConfig } from './types'
import { AppError, OPERATIONAL_CODES } from './app-error'

export type { ErrorContext, ErrorReporterConfig }
export { AppError, OPERATIONAL_CODES }

/**
 * Initialises the Sentry Next.js SDK for browser-side error capture.
 *
 * No `beforeSend` scrubber is applied here because browser events do not
 * contain server-side secrets. `sendDefaultPii: false` prevents Sentry
 * from automatically attaching user IP addresses and email from the session.
 */
export function initErrorReporter(config: ErrorReporterConfig): void {
  Sentry.init({
    dsn: config.dsn,
    environment: config.environment,
    release: config.release,
    tracesSampleRate: config.tracesSampleRate ?? 0.05,
    sendDefaultPii: false,
  })
}

/**
 * Applies structured `ErrorContext` as Sentry scope tags on the client side.
 * Same tag names as server adapters so Sentry issues can be correlated across
 * browser and server events.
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

/** No-op on the client — browser page lifecycle handles cleanup. */
export async function shutdown(): Promise<void> {}
