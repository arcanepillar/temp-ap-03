/**
 * @module routes/validation
 * Shared Zod schemas and the generic JSON body parser used across all routes.
 *
 * All schemas enforce that optional dates arrive as ISO-8601 datetime strings
 * and are automatically converted to `Date` objects by the Zod transform.
 * This keeps date handling consistent regardless of which app backend posts
 * the data.
 */
import { z } from 'zod'

/**
 * Reusable Zod schema for optional ISO-8601 date fields.
 * Transforms a valid datetime string to a `Date` object; absent fields become
 * `undefined` (Prisma will skip the field on upsert).
 */
const optionalDate = z
  .string()
  .datetime()
  .optional()
  .transform((value) => (value ? new Date(value) : undefined))

/** Validated body for `PUT /installs/:appSlug/:storeHash`. */
export const installBodySchema = z.object({
  accessTokenEncrypted: z.string().min(1).optional(),
  appName: z.string().min(1).optional(),
  installedAt: optionalDate,
  lastOpenedAt: optionalDate,
  ownerEmail: z.string().email().optional(),
  platform: z.literal('bigcommerce').optional(),
  scopes: z.array(z.string()).optional(),
  status: z.string().min(1).optional(),
  storeName: z.string().min(1).optional(),
  storeUrl: z.string().url().optional(),
})

/** Validated body for `PUT /subscriptions/:appSlug/:storeHash`. */
export const subscriptionBodySchema = z.object({
  appName: z.string().min(1).optional(),
  billingInterval: z.string().min(1).optional(),
  cancelledAt: optionalDate,
  catalogVersion: z.string().min(1).optional(),
  currentPeriodEnd: optionalDate,
  currencyCode: z.string().min(1).optional(),
  entitlements: z.record(z.string(), z.unknown()).optional(),
  externalId: z.string().min(1).optional(),
  planId: z.string().min(1).optional(),
  planKey: z.string().min(1).optional(),
  platform: z.literal('bigcommerce').optional(),
  priceCents: z.number().int().nonnegative().optional(),
  productLevel: z.string().optional(),
  reconciliationStatus: z.string().min(1).optional(),
  selectedChannelIds: z.array(z.number().int().positive()).optional(),
  source: z.string().min(1).optional(),
  status: z.string().min(1),
  trialEndsAt: optionalDate,
})

/** Reusable transform for the optional `lastSeenAt` field on channel snapshots. */
const channelLastSeenAt = z
  .string()
  .datetime()
  .optional()
  .transform((value) => (value ? new Date(value) : undefined))

/**
 * Validated body for `PUT /channels/:appSlug/:storeHash`.
 * Capped at 250 channels per call — BigCommerce stores rarely exceed this, and
 * large batches are better handled with incremental syncs.
 */
export const channelSnapshotsBodySchema = z.object({
  channels: z.array(z.object({
    channelId: z.union([z.number().int().positive(), z.string().min(1)]),
    channelName: z.string().min(1).optional(),
    channelPlatform: z.string().min(1).optional(),
    isListableFromUi: z.boolean().optional(),
    isPrimary: z.boolean().optional(),
    lastSeenAt: channelLastSeenAt,
    platformChannelType: z.string().min(1).optional(),
    rawPayload: z.record(z.string(), z.unknown()).optional(),
    siteId: z.union([z.number().int().positive(), z.string().min(1)]).optional(),
    siteUrl: z.string().url().optional(),
    status: z.string().min(1).optional(),
  })).max(250),
  platform: z.literal('bigcommerce').optional(),
})

/** Validated body for `POST /billing-events`. */
export const billingEventBodySchema = z.object({
  eventType: z.string().min(1),
  payload: z.unknown().refine((value) => value !== undefined, 'payload is required'),
  source: z.string().min(1).optional(),
  subscriptionId: z.string().min(1).optional(),
})

/**
 * Parses and validates the JSON body of an incoming request against a Zod schema.
 *
 * Returns a discriminated union so callers can pattern-match on `.ok` without
 * needing try/catch. This approach keeps route handlers free of exception
 * handling boilerplate and produces consistent error JSON.
 *
 * @param request - Raw Fetch API `Request` object from Hono's `context.req.raw`.
 * @param schema  - Zod schema to validate the parsed body against.
 */
export async function parseJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<
  | {
      data: T
      ok: true
    }
  | {
      error: string
      issues?: z.ZodIssue[]
      ok: false
    }
> {
  let body: unknown

  try {
    body = await request.json()
  } catch {
    return {
      error: 'invalid_json',
      ok: false,
    }
  }

  const result = schema.safeParse(body)

  if (!result.success) {
    return {
      error: 'invalid_request',
      issues: result.error.issues,
      ok: false,
    }
  }

  return {
    data: result.data,
    ok: true,
  }
}
