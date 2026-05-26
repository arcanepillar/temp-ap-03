/**
 * Structured context attached to every Sentry error or message.
 *
 * All fields are optional so callers only pass what they know at the
 * point of capture. Tags are indexed in Sentry and can be used for
 * filtering, alerting, and fingerprinting.
 */
export interface ErrorContext {
  storeHash?: string
  appSlug?: string
  requestId?: string
  planTier?: string
  operation?: string
  tags?: Record<string, string>
}

/**
 * Configuration required to initialise the Sentry error reporter.
 *
 * `release` should be the Git SHA injected at deploy time (e.g. via
 * `NEXT_PUBLIC_SENTRY_RELEASE` or a Railway deploy variable) so Sentry
 * can link errors to source maps and commits.
 *
 * `tracesSampleRate` should be 0.05 (5%) in production to limit billing;
 * use 1.0 only in development or staging.
 */
export interface ErrorReporterConfig {
  dsn: string
  environment: string
  /** Git SHA injected at deploy time */
  release: string
  /** Fraction of transactions to trace. Use 0.05 in production. */
  tracesSampleRate?: number
}
