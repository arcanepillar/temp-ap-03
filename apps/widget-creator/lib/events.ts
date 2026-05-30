/**
 * @module events
 *
 * Lightweight fire-and-forget analytics event recorder. Events are persisted to the
 * AppEvent table and later rolled up by the /api/internal/rollup cron endpoint into
 * usage summaries that are pushed to Platform API. This is not a transactional data
 * store — failures are swallowed and captured by the error reporter so they never
 * block the calling route.
 *
 * Adding a new event type requires: (1) adding it to APP_EVENT_TYPES, (2) defining
 * its metadata schema in metaSchemas, and (3) calling recordEvent from the appropriate
 * route handler.
 */
import { z } from 'zod'
import { captureError } from '@arcane/error-reporter/node'
import prisma from './prisma'

const APP_SLUG = 'widget-creator'

export const APP_EVENT_TYPES = [
  'page.loaded',
  'template.created',
  'template.updated',
  'template.deleted',
  'template.imported',
  'template.exported',
  'template.rollback',
  'placement.saved',
  'billing.checkout',
] as const

export type AppEventType = (typeof APP_EVENT_TYPES)[number]

const metaSchemas = {
  'page.loaded': z.object({}).optional(),
  'template.created': z.object({
    templateId: z.number(),
  }),
  'template.updated': z.object({
    templateId: z.number(),
  }),
  'template.deleted': z.object({
    templateId: z.number(),
  }),
  'template.imported': z.object({
    templateId: z.number(),
  }),
  'template.exported': z.object({
    templateId: z.number(),
  }),
  'template.rollback': z.object({
    templateId: z.number(),
    versionId: z.number(),
  }),
  'placement.saved': z.object({
    channelId: z.number(),
    pageTemplate: z.string().optional(),
  }),
  'billing.checkout': z.object({
    tier: z.string(),
    kind: z.string(),
    channelCount: z.number().optional(),
  }),
} satisfies Record<AppEventType, z.ZodTypeAny>

type AppEventMeta = {
  [K in AppEventType]: z.infer<(typeof metaSchemas)[K]>
}

const MAX_META_BYTES = 2048

/**
 * Asynchronously persists an app event to the database without blocking the caller.
 * The metadata is validated against the event-type schema before write; if validation
 * fails or the DB write throws, the error is captured but not propagated.
 *
 * @param storeHash - The store this event belongs to.
 * @param eventType - Must match one of the APP_EVENT_TYPES keys.
 * @param meta - Optional structured metadata validated by the per-event Zod schema.
 * @param planTier - Current plan tier at time of event, used for segmentation.
 * @param requestId - Optional correlation ID for linking events to request traces.
 */
export function recordEvent<T extends AppEventType>(
  storeHash: string,
  eventType: T,
  meta?: AppEventMeta[T],
  planTier?: string,
  requestId?: string,
): void {
  void (async () => {
    try {
      const schema = metaSchemas[eventType] as z.ZodTypeAny
      const parsed = schema.safeParse(meta)
      if (!parsed.success) {
        return
      }

      const metaJson = parsed.data ? JSON.stringify(parsed.data) : null
      if (metaJson && metaJson.length > MAX_META_BYTES) {
        return
      }

      await prisma.appEvent.create({
        data: {
          appSlug: APP_SLUG,
          eventType,
          metadata: parsed.data ?? undefined,
          planTier,
          requestId,
          storeHash,
        },
      })
    } catch (err) {
      captureError(err, { appSlug: APP_SLUG, operation: 'recordEvent', storeHash })
    }
  })()
}
