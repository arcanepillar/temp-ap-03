/**
 * Next.js instrumentation hook — called once when the server process starts.
 *
 * Initialises Sentry error reporting only in the Node.js runtime, because the
 * CMS runs in a Railway container (always Node). The edge runtime guard prevents
 * the Node-specific Sentry SDK from being imported in edge builds where it would
 * crash at import time.
 *
 * Traces are sampled at 5% in production to avoid overwhelming Sentry quotas, but
 * kept at 100% locally so developers see full trace data during development.
 *
 * Sentry is intentionally bootstrapped only when `SENTRY_DSN` is present — the app
 * boots normally without it so local dev and CI do not require Sentry credentials.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { initErrorReporter } = await import('@arcane/error-reporter/next-server')

    if (process.env.SENTRY_DSN) {
      initErrorReporter({
        dsn: process.env.SENTRY_DSN,
        environment: process.env.SENTRY_ENVIRONMENT ?? 'development',
        release: process.env.SENTRY_RELEASE ?? 'unknown',
        // Low production sample rate to stay within Sentry transaction quota.
        tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.05 : 1.0,
      })
    }
  }
}
