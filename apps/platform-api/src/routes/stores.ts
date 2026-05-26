/**
 * @module routes/stores
 * Route handlers for store identity and subscription reads under `/stores/*`.
 *
 * These are read-only routes. Writes happen via the `/installs` and
 * `/subscriptions` routes. App backends read from here to build their own
 * session context without duplicating data queries.
 */
import { Hono } from 'hono'

import type { PlatformRepository } from '../repositories/platform-repository.js'

/**
 * Registers the store routes on a new Hono router and returns it.
 *
 * @param repository - Platform repository dependency (injected for testability).
 */
export function createStoresRoutes(repository: PlatformRepository) {
  const routes = new Hono()

  /**
   * Returns the cross-app context for a store, including all installed apps,
   * subscriptions, and eligible cross-sell campaign keys.
   *
   * `currentApp` is required so the response omits the calling app from the
   * `missingApps` list (a store cannot cross-sell an app it is already in).
   */
  routes.get('/:storeHash/context', async (context) => {
    const currentApp = context.req.query('currentApp')

    if (!currentApp) {
      return context.json({ error: 'current_app_query_required' }, 400)
    }

    const storeContext = await repository.getStoreContext(context.req.param('storeHash'), currentApp)

    if (!storeContext) {
      return context.json({ error: 'store_not_found' }, 404)
    }

    return context.json({ context: storeContext })
  })

  /**
   * Returns the subscription snapshot for a specific app on this store.
   * The `app` query parameter (app slug) is required.
   */
  routes.get('/:storeHash/subscription', async (context) => {
    const appSlug = context.req.query('app')

    if (!appSlug) {
      return context.json({ error: 'app_query_required' }, 400)
    }

    const subscription = await repository.getSubscription(context.req.param('storeHash'), appSlug)

    if (!subscription) {
      return context.json({ error: 'subscription_not_found' }, 404)
    }

    return context.json({ subscription })
  })

  /** Returns basic store identity (name, URL, owner email) for a store hash. */
  routes.get('/:storeHash', async (context) => {
    const store = await repository.getStore(context.req.param('storeHash'))

    if (!store) {
      return context.json({ error: 'store_not_found' }, 404)
    }

    return context.json({ store })
  })

  return routes
}
