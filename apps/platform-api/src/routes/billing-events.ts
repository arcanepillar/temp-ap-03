/**
 * @module routes/billing-events
 * Route handler for `POST /billing-events`.
 *
 * App backends post a summary of a BigCommerce billing lifecycle event
 * (purchase, upgrade, cancellation, etc.) here so that Platform API can
 * maintain a lightweight audit trail. The full event payload is stored but
 * only the event type and source are indexed for queries.
 */
import { Hono } from 'hono'

import type { PlatformRepository } from '../repositories/platform-repository.js'
import { billingEventBodySchema, parseJsonBody } from './validation.js'

/**
 * Registers the billing events routes on a new Hono router and returns it.
 *
 * @param repository - Platform repository dependency (injected for testability).
 */
export function createBillingEventsRoutes(repository: PlatformRepository) {
  const routes = new Hono()

  /** Record a single billing lifecycle event. Returns 201 with the created record. */
  routes.post('/', async (context) => {
    const parsed = await parseJsonBody(context.req.raw, billingEventBodySchema)

    if (!parsed.ok) {
      return context.json(parsed, 400)
    }

    const event = await repository.createBillingEvent(parsed.data)

    return context.json({ event }, 201)
  })

  return routes
}
