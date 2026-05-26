/**
 * @module @arcane/error-reporter/cloudflare
 * Sentry error reporter adapter for Cloudflare Workers (website on Cloudflare Pages).
 *
 * `@sentry/cloudflare` does not support `Sentry.init()` — instead, the Worker
 * handler is wrapped with `withSentry()` at the entry point. This adapter provides
 * the same function signatures as the other adapters so callers can import from
 * a single `@arcane/error-reporter` alias without knowing which runtime is active.
 *
 * See: https://docs.sentry.io/platforms/javascript/guides/cloudflare-workers/
 */
import {
  captureException,
  captureMessage as sentryCapture,
  withScope as sentryWithScope,
  setTag,
  type Scope,
} from '@sentry/cloudflare'
import type { ErrorContext, ErrorReporterConfig } from './types'
import { AppError, OPERATIONAL_CODES } from './app-error'

export type { ErrorContext, ErrorReporterConfig }
export { AppError, OPERATIONAL_CODES }

/**
 * No-op — `@sentry/cloudflare` is initialised by wrapping the Worker handler
 * with `withSentry()` at the entry point, not via `Sentry.init()`.
 *
 * This function exists for interface compatibility with the Node and Next.js
 * adapters so call sites that import this module do not need conditional guards.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function initErrorReporter(_config: ErrorReporterConfig): void {}

/**
 * Applies structured `ErrorContext` as Sentry scope tags.
 *
 * `@sentry/cloudflare` uses the global `setTag` rather than scope-local tags
 * because the Workers isolation model does not have per-request scope objects
 * in the same way Node.js does. The `scope` parameter is accepted for interface
 * compatibility but unused — the `void scope` line suppresses the lint warning.
 */
function applyContext(scope: Scope, ctx: ErrorContext): void {
  if (ctx.storeHash) setTag('store_hash', ctx.storeHash)
  if (ctx.appSlug) setTag('app_slug', ctx.appSlug)
  if (ctx.requestId) setTag('request_id', ctx.requestId)
  if (ctx.planTier) setTag('plan_tier', ctx.planTier)
  if (ctx.operation) setTag('operation', ctx.operation)
  if (ctx.tags) {
    for (const [k, v] of Object.entries(ctx.tags)) setTag(k, v)
  }
  // keep scope parameter for interface compatibility
  void scope
}

/**
 * Captures an error in Sentry with optional structured context.
 * Operational `AppError` codes use code-based fingerprinting via `scope.setFingerprint`.
 */
export function captureError(err: unknown, ctx?: ErrorContext): void {
  sentryWithScope((scope) => {
    if (ctx) applyContext(scope, ctx)
    if (err instanceof AppError) {
      setTag('error_code', err.code)
      if (OPERATIONAL_CODES.has(err.code)) {
        scope.setFingerprint([err.code])
      }
    }
    captureException(err)
  })
}

/** Captures a non-exception message in Sentry with optional structured context. */
export function captureMessage(msg: string, ctx?: ErrorContext): void {
  sentryWithScope((scope) => {
    if (ctx) applyContext(scope, ctx)
    sentryCapture(msg)
  })
}

/**
 * Runs `fn` inside a Sentry scope enriched with the given context.
 * All captures within `fn` inherit the applied tags.
 */
export function withErrorScope(ctx: ErrorContext, fn: () => void): void {
  sentryWithScope((scope) => {
    applyContext(scope, ctx)
    fn()
  })
}

/** No-op — Cloudflare Workers have no SIGTERM lifecycle to hook into. */
export async function shutdown(): Promise<void> {}
