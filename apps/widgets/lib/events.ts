import { z } from 'zod'
import { captureError } from '@arcane/error-reporter/node'
import prisma from './prisma'

const APP_SLUG = 'widgets'

export const APP_EVENT_TYPES = [
  'page.loaded',
  'template.enabled',
  'template.disabled',
  'placement.saved',
  'page.installed',
  'billing.checkout',
] as const

export type AppEventType = (typeof APP_EVENT_TYPES)[number]

const metaSchemas = {
  'page.loaded': z.object({}).optional(),
  'template.enabled': z.object({
    templateId: z.number(),
    channelId: z.number(),
    minTier: z.string().optional(),
  }),
  'template.disabled': z.object({
    templateId: z.number(),
    channelId: z.number(),
  }),
  'placement.saved': z.object({
    channelId: z.number(),
    pageTemplate: z.string().optional(),
  }),
  'page.installed': z.object({
    groupId: z.number(),
    channelId: z.number(),
    pageId: z.number(),
    placementCount: z.number(),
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
