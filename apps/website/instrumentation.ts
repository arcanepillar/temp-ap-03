// initErrorReporter is a no-op for the Cloudflare runtime — @sentry/cloudflare uses
// the withSentry wrapper pattern instead of a global init(). captureError() still works.
// See packages/error-reporter/src/cloudflare.ts for details.
export async function register() {
  if (process.env.SENTRY_DSN) {
    const { initErrorReporter } = await import('@arcane/error-reporter/cloudflare')
    initErrorReporter({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.SENTRY_ENVIRONMENT ?? 'development',
      release: process.env.SENTRY_RELEASE ?? 'unknown',
    })
  }
}
