import { z } from 'zod'
import { captureError } from '@arcane/error-reporter/node'
import prisma from './prisma'

const APP_SLUG = 'duplicator'

// Typed allowlist — compile-time guard against arbitrary event strings.
export const APP_EVENT_TYPES = [
  'page.loaded',
  'duplication.started',
  'duplication.completed',
  'duplication.failed',
  'billing.checkout',
] as const

export type AppEventType = (typeof APP_EVENT_TYPES)[number]

const metaSchemas = {
  'page.loaded': z.object({}).optional(),
  'duplication.started': z.object({
    sourceTemplate: z.string(),
    mode: z.enum(['full', 'selective']),
    channelId: z.number(),
  }),
  'duplication.completed': z.object({
    sourceTemplate: z.string(),
    destTemplate: z.string(),
    mode: z.enum(['full', 'selective']),
    channelId: z.number(),
    widgetsCopied: z.number(),
  }),
  'duplication.failed': z.object({
    sourceTemplate: z.string(),
    mode: z.enum(['full', 'selective']).optional(),
    channelId: z.number().optional(),
    reason: z.string().optional(),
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

// Fire-and-forget — callers cannot await this, so DB errors never block request path.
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
