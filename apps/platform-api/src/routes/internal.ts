/**
 * @module routes/internal
 * Internal operational routes under `/internal/*`.
 *
 * These routes expose operational data (usage summaries, aggregate metrics)
 * that is consumed by internal tooling and dashboards — not by app frontends
 * or public-facing APIs. All routes require service-token auth (configured in
 * `app.ts`).
 */
import { Hono } from 'hono'
import { z } from 'zod'

import type { PlatformRepository } from '../repositories/platform-repository.js'
import { parseJsonBody } from './validation.js'

/**
 * Body schema for `POST /internal/usage-summary`.
 * Dates are ISO-8601 strings that are converted to `Date` objects by Zod.
 */
const usageSummaryBodySchema = z.object({
  appSlug: z.string().min(1),
  metrics: z.record(z.string(), z.unknown()),
  periodEnd: z.string().datetime(),
  periodStart: z.string().datetime(),
  storeHash: z.string().min(1),
})

/**
 * Registers the internal routes on a new Hono router and returns it.
 *
 * @param repository - Platform repository dependency (injected for testability).
 */
export function createInternalRoutes(repository: PlatformRepository) {
  const routes = new Hono()

  /**
   * Record or update a usage metrics summary for a specific billing period.
   * Called by app backends after aggregating per-store usage data.
   */
  routes.post('/usage-summary', async (context) => {
    const parsed = await parseJsonBody(context.req.raw, usageSummaryBodySchema)

    if (!parsed.ok) {
      return context.json(parsed, 400)
    }

    const summary = await repository.upsertUsageSummary({
      appSlug: parsed.data.appSlug,
      metrics: parsed.data.metrics,
      periodEnd: new Date(parsed.data.periodEnd),
      periodStart: new Date(parsed.data.periodStart),
      storeHash: parsed.data.storeHash,
    })

    return context.json({ summary })
  })

  /**
   * Returns aggregate operational metrics (active installs, plan distribution,
   * billing event counts) for all apps. Intended for internal dashboards only.
   */
  routes.get('/metrics', async (context) => {
    const metrics = await repository.getMetrics()
    return context.json({ metrics })
  })

  return routes
}
