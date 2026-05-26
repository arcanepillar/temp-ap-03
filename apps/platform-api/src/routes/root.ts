/**
 * @module routes/root
 * Root route at `GET /` — returns service metadata and an endpoint directory.
 *
 * This is a public, unauthenticated route intended as a developer-facing
 * discovery aid. It does not expose any sensitive data.
 */
import { Hono } from 'hono'

/**
 * Registers the root route and returns the router.
 */
export function createRootRoutes() {
  const routes = new Hono()

  routes.get('/', (context) =>
    context.json({
      ok: true,
      service: 'platform-api',
      endpoints: {
        billingEvents: '/billing-events',
        channels: '/channels/:appSlug/:storeHash',
        health: '/healthz',
        stores: '/stores/:storeHash',
        storeContext: '/stores/:storeHash/context?currentApp=duplicator',
        storeSubscription: '/stores/:storeHash/subscription?app=duplicator',
        install: '/installs/:appSlug/:storeHash',
        uninstall: '/installs/:appSlug/:storeHash/uninstall',
        subscription: '/subscriptions/:appSlug/:storeHash',
      },
    }),
  )

  return routes
}
