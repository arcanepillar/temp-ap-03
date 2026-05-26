/**
 * @module index
 * Entry point for the Platform API Node.js process.
 *
 * Responsibilities:
 * 1. Initialise Sentry error reporting (if SENTRY_DSN is present).
 * 2. Create the Hono app and start the HTTP server.
 * 3. Register a SIGTERM handler for graceful shutdown on Railway.
 *
 * This file should not contain business logic. Keep it thin so that
 * `createApp` can be imported and tested independently.
 */
import { serve } from '@hono/node-server'
import { initErrorReporter, shutdown as shutdownErrorReporter } from '@arcane/error-reporter/node'
import { shutdown as shutdownLogger } from '@arcane/logger'

import { createApp } from './app.js'
import { env } from './utils/env.js'
import { logger } from './utils/logger.js'

// Sentry is optional — the service runs without it in local dev.
// tracesSampleRate is reduced in production to avoid high Sentry volume.
if (env.SENTRY_DSN) {
  initErrorReporter({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT,
    release: env.SENTRY_RELEASE ?? 'unknown',
    tracesSampleRate: env.NODE_ENV === 'production' ? 0.05 : 1.0,
  })
}

const app = createApp()

const server = serve(
  {
    fetch: app.fetch,
    port: env.PORT,
  },
  (info) => {
    logger.info({ port: info.port }, 'Platform API listening')
  },
)

/**
 * Graceful shutdown on SIGTERM (sent by Railway / Docker on deploy or scale-in).
 *
 * Order matters: stop accepting new connections first, then flush buffered
 * Sentry events and logger output before exiting. Without flushing, the last
 * few error events before a crash may be silently dropped.
 */
process.on('SIGTERM', async () => {
  logger.info({}, 'SIGTERM received — shutting down')
  server.close()
  await shutdownErrorReporter()
  await shutdownLogger()
  process.exit(0)
})
