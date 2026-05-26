/**
 * @module routes/subscriptions
 * Route handler for `PUT /subscriptions/:appSlug/:storeHash`.
 *
 * App backends call this endpoint after reconciling subscription state from
 * BigCommerce Unified Billing webhooks. The subscription snapshot is the
 * authoritative billing state used by entitlement checks — keeping it up to
 * date is critical for correct feature gating.
 */
import { Hono } from 'hono'

import type { PlatformRepository } from '../repositories/platform-repository.js'
import { parseJsonBody, subscriptionBodySchema } from './validation.js'

/**
 * Registers the subscription routes on a new Hono router and returns it.
 *
 * @param repository - Platform repository dependency (injected for testability).
 */
export function createSubscriptionsRoutes(repository: PlatformRepository) {
  const routes = new Hono()

  /**
   * Create or update a subscription snapshot for one app+store pair.
   * Called after webhook reconciliation or a manual billing sync.
   */
  routes.put('/:appSlug/:storeHash', async (context) => {
    const parsed = await parseJsonBody(context.req.raw, subscriptionBodySchema)

    if (!parsed.ok) {
      return context.json(parsed, 400)
    }

    const subscription = await repository.upsertSubscription({
      ...parsed.data,
      appSlug: context.req.param('appSlug'),
      storeHash: context.req.param('storeHash'),
    })

    return context.json({ subscription })
  })

  return routes
}
