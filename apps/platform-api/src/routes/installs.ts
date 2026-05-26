/**
 * @module routes/installs
 * Route handlers for app install and uninstall lifecycle events.
 *
 * App backends call `PUT /installs/:appSlug/:storeHash` during the OAuth
 * callback to create or update the install record, including storing the
 * encrypted access token. They call `POST .../uninstall` when receiving
 * the BigCommerce uninstall webhook.
 *
 * These routes are the authoritative source of install status in Platform DB
 * — downstream entitlement checks and cross-app context all read from here.
 */
import { Hono } from 'hono'

import type { PlatformRepository } from '../repositories/platform-repository.js'
import { installBodySchema, parseJsonBody } from './validation.js'

/**
 * Registers the install routes on a new Hono router and returns it.
 *
 * @param repository - Platform repository dependency (injected for testability).
 */
export function createInstallsRoutes(repository: PlatformRepository) {
  const routes = new Hono()

  /**
   * Create or update an app install record for the given app+store pair.
   * Called during OAuth auth and on every signed-payload launch to keep
   * `lastOpenedAt` current.
   */
  routes.put('/:appSlug/:storeHash', async (context) => {
    const parsed = await parseJsonBody(context.req.raw, installBodySchema)

    if (!parsed.ok) {
      return context.json(parsed, 400)
    }

    const install = await repository.upsertInstall({
      ...parsed.data,
      appSlug: context.req.param('appSlug'),
      storeHash: context.req.param('storeHash'),
    })

    return context.json({ install })
  })

  /**
   * Mark an app install as uninstalled.
   * Called when an app receives the BigCommerce `store/app/uninstalled` webhook.
   * No body is required — the uninstall timestamp is set server-side.
   */
  routes.post('/:appSlug/:storeHash/uninstall', async (context) => {
    const install = await repository.markUninstalled(
      context.req.param('appSlug'),
      context.req.param('storeHash'),
    )

    return context.json({ install })
  })

  return routes
}
