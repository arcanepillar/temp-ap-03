/**
 * @module routes/health
 * Unauthenticated health check route at `GET /healthz`.
 *
 * Used by Railway's health-check probe to determine whether the service
 * should receive traffic. No database query is performed — the endpoint
 * only verifies that the Node.js process is alive and responsive.
 *
 * This endpoint intentionally bypasses service-token auth so that Railway
 * (and other infra) can probe it without needing an API token.
 */
import { Hono } from 'hono'

/**
 * Registers the health check route and returns the router.
 */
export function createHealthRoutes() {
  const routes = new Hono()

  routes.get('/', (context) =>
    context.json({
      ok: true,
      service: 'platform-api',
    }),
  )

  return routes
}
