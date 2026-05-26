/**
 * @module routes/channels
 * Route handler for `PUT /channels/:appSlug/:storeHash`.
 *
 * App backends call this endpoint after fetching channels from the BigCommerce
 * Channels API to keep Platform API's channel snapshots in sync. Snapshots are
 * used for billing entitlement checks and cross-app context without requiring
 * a live BigCommerce API call on every request.
 */
import { Hono } from 'hono'

import type { PlatformRepository } from '../repositories/platform-repository.js'
import { channelSnapshotsBodySchema, parseJsonBody } from './validation.js'

/**
 * Registers the channels routes on a new Hono router and returns it.
 *
 * @param repository - Platform repository dependency (injected for testability).
 */
export function createChannelsRoutes(repository: PlatformRepository) {
  const routes = new Hono()

  /**
   * Bulk-upsert channel snapshots for one app+store pair.
   * Accepts up to 250 channels per request (enforced by the body schema).
   */
  routes.put('/:appSlug/:storeHash', async (context) => {
    const parsed = await parseJsonBody(context.req.raw, channelSnapshotsBodySchema)

    if (!parsed.ok) {
      return context.json(parsed, 400)
    }

    const channels = await repository.upsertChannelSnapshots({
      ...parsed.data,
      appSlug: context.req.param('appSlug'),
      storeHash: context.req.param('storeHash'),
    })

    return context.json({ channels })
  })

  return routes
}
