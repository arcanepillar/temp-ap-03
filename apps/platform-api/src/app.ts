/**
 * @module app
 * Core Hono application factory for the Platform API service.
 *
 * This module wires together all routes, middleware, and the repository
 * dependency. It is intentionally separate from `index.ts` so tests can
 * import `createApp` with an in-memory repository without starting a real
 * HTTP server.
 */
import { Hono } from 'hono'

import { createBillingEventsRoutes } from './routes/billing-events.js'
import { createChannelsRoutes } from './routes/channels.js'
import { createHealthRoutes } from './routes/health.js'
import { createInstallsRoutes } from './routes/installs.js'
import { createInternalRoutes } from './routes/internal.js'
import { createRootRoutes } from './routes/root.js'
import { createStoresRoutes } from './routes/stores.js'
import { createSubscriptionsRoutes } from './routes/subscriptions.js'
import { createServiceAuthMiddleware, parseTokenHashes } from './middleware/service-auth.js'
import { requestIdMiddleware } from './middleware/request-id.js'
import type { PlatformRepository } from './repositories/platform-repository.js'
import { MissingPlatformRepository } from './repositories/platform-repository.js'
import { createPrismaPlatformRepository } from './repositories/prisma-platform-repository.js'
import { env } from './utils/env.js'
import { logger } from './utils/logger.js'

/**
 * Options accepted by {@link createApp}.
 *
 * Both fields are optional so that tests can override them without needing
 * a real database or real service tokens.
 */
export type PlatformApiOptions = {
  /** Override the default Prisma-backed repository (used in tests). */
  repository?: PlatformRepository
  /**
   * Pre-computed SHA-256 hashes of allowed service tokens.
   * Falls back to {@link env.PLATFORM_API_TOKEN_HASHES} when omitted.
   */
  tokenHashes?: string[]
}

/**
 * Creates the default repository based on the runtime environment.
 *
 * Returns a {@link MissingPlatformRepository} (which throws on every call)
 * when DATABASE_URL is absent, so the app can still boot in restricted
 * environments without crashing on import. Every request to a protected
 * route will fail with a hard error, making misconfiguration obvious.
 */
function createDefaultRepository() {
  if (!env.DATABASE_URL) {
    return new MissingPlatformRepository()
  }

  return createPrismaPlatformRepository(env.DATABASE_URL)
}

/**
 * Builds and returns the configured Hono application.
 *
 * Route layout:
 * - `/` and `/healthz` are public (no auth).
 * - All other route groups require a valid `Authorization: Bearer` token
 *   whose SHA-256 hash is listed in `PLATFORM_API_TOKEN_HASHES`.
 *
 * Service-level auth is applied via middleware **before** the route handler
 * is reached, so route handlers can assume the caller is authenticated.
 *
 * @param options - Optional overrides for testing (repository, token hashes).
 */
export function createApp(options: PlatformApiOptions = {}) {
  const app = new Hono()
  const repository = options.repository ?? createDefaultRepository()
  const serviceAuth = createServiceAuthMiddleware({
    tokenHashes: options.tokenHashes ?? parseTokenHashes(env.PLATFORM_API_TOKEN_HASHES),
  })

  // Attach request ID to every request so structured logs can be correlated.
  app.use('*', requestIdMiddleware)

  // Public routes — no service-token requirement.
  app.route('/', createRootRoutes())
  app.route('/healthz', createHealthRoutes())

  // Apply service auth middleware before mounting protected route groups.
  app.use('/billing-events/*', serviceAuth)
  app.use('/channels/*', serviceAuth)
  app.use('/installs/*', serviceAuth)
  app.use('/internal/*', serviceAuth)
  app.use('/stores/*', serviceAuth)
  app.use('/subscriptions/*', serviceAuth)

  app.route('/billing-events', createBillingEventsRoutes(repository))
  app.route('/channels', createChannelsRoutes(repository))
  app.route('/installs', createInstallsRoutes(repository))
  app.route('/internal', createInternalRoutes(repository))
  app.route('/stores', createStoresRoutes(repository))
  app.route('/subscriptions', createSubscriptionsRoutes(repository))

  // Generic 404 — keeps responses machine-readable JSON throughout.
  app.notFound((context) =>
    context.json(
      {
        error: 'not_found',
      },
      404,
    ),
  )

  // Top-level error handler — prevents unhandled Promise rejections from
  // leaking stack traces to callers. Always logs with requestId for tracing.
  app.onError((error, context) => {
    const requestId = context.get('requestId')
    logger.error({ error, requestId }, 'Unhandled Platform API error')

    return context.json(
      {
        error: 'internal_error',
      },
      500,
    )
  })

  return app
}
