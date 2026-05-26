/**
 * @module platform-sync
 *
 * Durable outbox queue for Platform API synchronization events. Server routes enqueue
 * events (install, uninstall, subscription, channel_snapshot, billing_event, usage_summary)
 * into the PlatformSyncEvent table, then call `schedulePlatformSyncFlush` to trigger a
 * small async batch delivery in the same request's event-loop turn.
 *
 * The queue is necessary because Platform API calls happen in request hot paths — any
 * transient Platform API failure must not block the BigCommerce webhook or user action.
 * The processor retries with exponential backoff up to MAX_BACKOFF_MS.
 *
 * Stale processing rows (stuck in "processing" for >10 minutes) are retried as if they
 * were failed, guarding against crash-mid-delivery without double-delivery risk in
 * the normal case.
 */
import { createPlatformClient } from '@arcane/platform-client';
import type { Prisma } from '@/lib/generated/prisma/client';
import { logger } from './logger';

export type PlatformSyncEventType =
    | 'billing_event'
    | 'channel_snapshot'
    | 'install'
    | 'subscription'
    | 'uninstall'
    | 'usage_summary';

export type PlatformSyncResult = {
    delivered: number;
    failed: number;
    processed: number;
    skipped: boolean;
};

const DEFAULT_BATCH_LIMIT = 25;
const MAX_BACKOFF_MS = 60 * 60 * 1000;
const PROCESSING_STALE_MS = 10 * 60 * 1000;

/**
 * Lazily imports Prisma to avoid circular import issues when platform-sync is
 * imported early in the server boot sequence.
 */
const getPrisma = async () => {
    const { default: prisma } = await import('./prisma');
    return prisma;
};

/**
 * Returns a Platform API client when both required env vars are configured.
 * Returns null in local/test environments where Platform API is not available,
 * so callers can skip sync gracefully without throwing.
 */
const getPlatformClient = () => {
    const baseUrl = process.env.PLATFORM_API_URL;
    const token = process.env.PLATFORM_API_TOKEN;

    if (!baseUrl || !token) return null;
    return createPlatformClient({ baseUrl, token });
};

/** Safely extracts an error message string from any thrown value. */
const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : String(error);

/**
 * Asserts that a Prisma JSON value is a plain object (not array or primitive).
 * Platform sync payloads are always stored as objects so this is a safety invariant.
 */
const asRecord = (payload: Prisma.JsonValue): Record<string, unknown> => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('Platform sync payload must be an object');
    }

    return payload as Record<string, unknown>;
};

const stringField = (payload: Record<string, unknown>, key: string): string => {
    const value = payload[key];
    if (typeof value !== 'string' || !value) {
        throw new Error(`Platform sync payload missing ${key}`);
    }
    return value;
};

const optionalStringField = (payload: Record<string, unknown>, key: string) => {
    const value = payload[key];
    return typeof value === 'string' && value ? value : undefined;
};

const optionalNumberField = (payload: Record<string, unknown>, key: string) => {
    const value = payload[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
};

const optionalNumberArrayField = (payload: Record<string, unknown>, key: string) => {
    const value = payload[key];
    return Array.isArray(value)
        ? value.filter((item): item is number => Number.isInteger(item) && item > 0)
        : undefined;
};

const optionalRecordField = (payload: Record<string, unknown>, key: string) => {
    const value = payload[key];
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : undefined;
};

/**
 * Recursively strips undefined values from a nested object so it can be safely
 * stored as a Prisma JsonValue. Prisma's JSON input type does not accept undefined;
 * null is used for intentional absence and must be preserved.
 */
const stripUndefined = (value: unknown): Prisma.InputJsonValue => {
    if (Array.isArray(value)) {
        return value.map((item) => stripUndefined(item));
    }

    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value)
                .filter(([, child]) => child !== undefined)
                .map(([key, child]) => [key, stripUndefined(child)]),
        ) as Prisma.InputJsonObject;
    }

    return value as Prisma.InputJsonValue;
};

/**
 * Dispatches a single sync event to the Platform API client. Each supported
 * `eventType` maps to a specific Platform API operation. Throws on unrecognized
 * event types so the caller can mark the event as failed instead of silently dropping it.
 */
async function deliverPayload(
    client: ReturnType<typeof createPlatformClient>,
    eventType: string,
    payloadValue: Prisma.JsonValue,
) {
    const payload = asRecord(payloadValue);

    if (eventType === 'install') {
        const appSlug = stringField(payload, 'appSlug');
        const storeHash = stringField(payload, 'storeHash');
        await client.upsertInstall(appSlug, storeHash, {
            accessTokenEncrypted: optionalStringField(payload, 'accessTokenEncrypted'),
            appName: optionalStringField(payload, 'appName'),
            installedAt: optionalStringField(payload, 'installedAt'),
            lastOpenedAt: optionalStringField(payload, 'lastOpenedAt'),
            ownerEmail: optionalStringField(payload, 'ownerEmail'),
            scopes: Array.isArray(payload.scopes)
                ? payload.scopes.filter((scope): scope is string => typeof scope === 'string')
                : undefined,
            status: optionalStringField(payload, 'status') ?? 'installed',
        });
        return;
    }

    if (eventType === 'uninstall') {
        await client.markUninstalled(
            stringField(payload, 'appSlug'),
            stringField(payload, 'storeHash'),
        );
        return;
    }

    if (eventType === 'subscription') {
        const appSlug = stringField(payload, 'appSlug');
        const storeHash = stringField(payload, 'storeHash');
        await client.upsertSubscription(appSlug, storeHash, {
            appName: optionalStringField(payload, 'appName'),
            billingInterval: optionalStringField(payload, 'billingInterval'),
            cancelledAt: optionalStringField(payload, 'cancelledAt'),
            catalogVersion: optionalStringField(payload, 'catalogVersion'),
            currentPeriodEnd: optionalStringField(payload, 'currentPeriodEnd'),
            currencyCode: optionalStringField(payload, 'currencyCode'),
            entitlements: optionalRecordField(payload, 'entitlements'),
            externalId: optionalStringField(payload, 'externalId'),
            planId: optionalStringField(payload, 'planId'),
            planKey: optionalStringField(payload, 'planKey'),
            priceCents: optionalNumberField(payload, 'priceCents'),
            productLevel: optionalStringField(payload, 'productLevel'),
            reconciliationStatus: optionalStringField(payload, 'reconciliationStatus'),
            selectedChannelIds: optionalNumberArrayField(payload, 'selectedChannelIds'),
            source: optionalStringField(payload, 'source') ?? 'bigcommerce',
            status: stringField(payload, 'status'),
            trialEndsAt: optionalStringField(payload, 'trialEndsAt'),
        });
        return;
    }

    if (eventType === 'channel_snapshot') {
        const channels = Array.isArray(payload.channels)
            ? payload.channels.filter((channel): channel is Record<string, unknown> =>
                Boolean(channel) && typeof channel === 'object' && !Array.isArray(channel),
            )
            : [];
        await client.upsertChannelSnapshots(
            stringField(payload, 'appSlug'),
            stringField(payload, 'storeHash'),
            {
                channels: channels.map((channel) => ({
                    channelId: stringField(channel, 'channelId'),
                    channelName: optionalStringField(channel, 'channelName'),
                    channelPlatform: optionalStringField(channel, 'channelPlatform'),
                    isListableFromUi: channel.isListableFromUi === undefined ? undefined : Boolean(channel.isListableFromUi),
                    isPrimary: channel.isPrimary === undefined ? undefined : Boolean(channel.isPrimary),
                    lastSeenAt: optionalStringField(channel, 'lastSeenAt'),
                    platformChannelType: optionalStringField(channel, 'platformChannelType'),
                    rawPayload: optionalRecordField(channel, 'rawPayload'),
                    siteId: optionalStringField(channel, 'siteId'),
                    siteUrl: optionalStringField(channel, 'siteUrl'),
                    status: optionalStringField(channel, 'status'),
                })),
                platform: 'bigcommerce',
            },
        );
        return;
    }

    if (eventType === 'billing_event') {
        await client.createBillingEvent({
            eventType: stringField(payload, 'eventType'),
            payload: payload.payload,
            source: optionalStringField(payload, 'source') ?? 'bigcommerce',
            subscriptionId: optionalStringField(payload, 'subscriptionId'),
        });
        return;
    }

    if (eventType === 'usage_summary') {
        await client.upsertUsageSummary({
            appSlug: stringField(payload, 'appSlug'),
            metrics: asRecord(payload.metrics as Prisma.JsonValue),
            periodEnd: stringField(payload, 'periodEnd'),
            periodStart: stringField(payload, 'periodStart'),
            storeHash: stringField(payload, 'storeHash'),
        });
        return;
    }

    throw new Error(`Unsupported Platform sync event type: ${eventType}`);
}

/**
 * Persists a Platform sync event to the outbox queue. Returns the new event's ID
 * on success or null if the enqueue fails (e.g. DB unavailable) — failures are
 * logged but never propagate to the calling route handler.
 *
 * The payload is stripped of undefined values before storage to satisfy Prisma's
 * JSON type requirements.
 */
export async function enqueuePlatformSyncEvent(
    eventType: PlatformSyncEventType,
    payload: unknown,
): Promise<string | null> {
    try {
        const prisma = await getPrisma();
        const event = await prisma.platformSyncEvent.create({
            data: {
                eventType,
                payload: stripUndefined(payload),
                status: 'pending',
            },
            select: { id: true },
        });
        return event.id;
    } catch (error) {
        logger.warn(
            { eventType },
            `Platform sync enqueue failed: ${getErrorMessage(error)}`,
        );
        return null;
    }
}

/**
 * Dequeues and delivers up to `limit` pending sync events to the Platform API.
 * Returns a result summary so the /api/internal/platform-sync cron endpoint can
 * report delivery stats. Returns `skipped: true` when the Platform client is not
 * configured (local/test environment without PLATFORM_API_URL).
 *
 * Events in "processing" status older than PROCESSING_STALE_MS are included so
 * that events stuck due to a prior crash are retried in the next batch.
 *
 * Per-event failures increment the attempt counter and schedule a next retry with
 * exponential backoff, capped at MAX_BACKOFF_MS.
 */
export async function processPlatformSyncBatch(
    limit = DEFAULT_BATCH_LIMIT,
): Promise<PlatformSyncResult> {
    const client = getPlatformClient();
    if (!client) {
        return { delivered: 0, failed: 0, processed: 0, skipped: true };
    }

    const prisma = await getPrisma();
    const now = new Date();
    const staleBefore = new Date(now.getTime() - PROCESSING_STALE_MS);
    const events = await prisma.platformSyncEvent.findMany({
        orderBy: { createdAt: 'asc' },
        take: limit,
        where: {
            OR: [
                {
                    nextAttemptAt: { lte: now },
                    status: { in: ['pending', 'failed'] },
                },
                {
                    status: 'processing',
                    updatedAt: { lt: staleBefore },
                },
            ],
        },
    });

    let delivered = 0;
    let failed = 0;

    for (const event of events) {
        try {
            const processing = await prisma.platformSyncEvent.update({
                data: {
                    attempts: { increment: 1 },
                    lastError: null,
                    status: 'processing',
                },
                select: {
                    attempts: true,
                    eventType: true,
                    payload: true,
                },
                where: { id: event.id },
            });

            await deliverPayload(client, processing.eventType, processing.payload);

            await prisma.platformSyncEvent.update({
                data: {
                    deliveredAt: new Date(),
                    lastError: null,
                    status: 'delivered',
                },
                where: { id: event.id },
            });
            delivered += 1;
        } catch (error) {
            const attempts = event.attempts + 1;
            const delayMs = Math.min(MAX_BACKOFF_MS, 60_000 * 2 ** Math.max(0, attempts - 1));
            await prisma.platformSyncEvent.update({
                data: {
                    lastError: getErrorMessage(error),
                    nextAttemptAt: new Date(Date.now() + delayMs),
                    status: 'failed',
                },
                where: { id: event.id },
            });
            failed += 1;
        }
    }

    return {
        delivered,
        failed,
        processed: events.length,
        skipped: false,
    };
}

/**
 * Fire-and-forget flush of up to `limit` pending sync events. Called at the end
 * of any request that enqueues a Platform sync event so events are delivered promptly
 * without waiting for the next scheduled cron run. Errors are logged but swallowed
 * since this runs outside the request/response cycle.
 */
export function schedulePlatformSyncFlush(limit = 5) {
    processPlatformSyncBatch(limit).catch((error) => {
        logger.warn({}, `Platform sync flush failed: ${getErrorMessage(error)}`);
    });
}
