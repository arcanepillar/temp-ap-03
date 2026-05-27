/**
 * @module lib/db
 * All Prisma persistence helpers for the Duplicator app.
 *
 * Organised into four sections:
 * 1. `db` object — install/session operations that satisfy the `@arcane/bigcommerce-auth` `Db`
 *    interface (setUser, setStore, setStoreUser, etc.)
 * 2. Plan helpers — free-tier quota counters, channel locking, paid-plan channel allowlists
 * 3. Duplication log helpers — append-only audit trail for copy and restore operations
 * 4. Billing helpers — BillingChange lifecycle (create, checkout, complete, abandon, fail),
 *    plan billing-state sync, and restore-point management
 *
 * All access tokens are encrypted at rest via `encryptAccessToken` before writing and
 * decrypted on read via `decryptAccessToken`. Never store or return a raw BC access token.
 */
import prisma from './prisma';
import { decryptAccessToken, encryptAccessToken } from './encryption';
import { normalizeChannelIds } from './utils';
import { Db, SessionProps, CreateDuplicationLog } from '../types';
import { Prisma } from '@/lib/generated/prisma/client';
import type { BillingChange, Plan, DuplicationLog, RestorePoint } from '@/lib/generated/prisma/client';

/**
 * Persistence helpers for install/load/session state plus plan and duplication-log
 * bookkeeping. The auth layer depends on these staying idempotent across repeated
 * BigCommerce callbacks.
 */
const getStoreHash = ({ context, store_hash: storeHash, sub }: SessionProps) => {
    if (storeHash) return storeHash;

    const contextString = String(context ?? sub ?? '');
    return contextString.split('/')[1] || '';
};

const db: Db = {
    async setUser({ user }) {
        if (!user) return;

        await prisma.user.upsert({
            where: { userId: user.id },
            create: {
                userId: user.id,
                email: user.email,
                username: user.username,
            },
            update: {
                email: user.email,
                username: user.username,
            },
        });
    },

    async setStore(session) {
        const { access_token: accessToken, account_uuid: merchantAccountUuid, owner, scope, user } = session;
        const storeHash = getStoreHash(session);
        const adminId = owner?.id ?? (accessToken ? user?.id : undefined);
        const encryptedAccessToken =
            accessToken !== undefined ? encryptAccessToken(accessToken) : undefined;

        if (!storeHash) return;

        await prisma.store.upsert({
            where: { storeHash },
            create: {
                adminId: adminId ?? null,
                storeHash,
                accessToken: encryptedAccessToken ?? null,
                merchantAccountUuid: merchantAccountUuid ?? null,
                scope: scope ?? null,
                uninstalledAt: null,
            },
            update: {
                ...(adminId !== undefined ? { adminId } : {}),
                ...(encryptedAccessToken !== undefined ? { accessToken: encryptedAccessToken } : {}),
                ...(merchantAccountUuid !== undefined ? { merchantAccountUuid } : {}),
                ...(scope !== undefined ? { scope } : {}),
                uninstalledAt: null,
            },
        });
    },

    async setStoreUser(session) {
        const { access_token: accessToken, owner, user } = session;
        const storeHash = getStoreHash(session);

        if (!user?.id || !storeHash) return;

        // BigCommerce can resend load/install callbacks; read first so we only upgrade
        // admin access when the new payload proves it.
        const existing = await prisma.storeUser.findUnique({
            where: {
                userId_storeHash: {
                    userId: user.id,
                    storeHash,
                },
            },
        });

        const isAdmin = Boolean(accessToken) || owner?.id === user.id;

        if (!existing) {
            await prisma.storeUser.create({
                data: {
                    isAdmin,
                    storeHash,
                    userId: user.id,
                },
            });
            return;
        }

        if (isAdmin && !existing.isAdmin) {
            await prisma.storeUser.update({
                where: {
                    userId_storeHash: {
                        userId: user.id,
                        storeHash,
                    },
                },
                data: { isAdmin: true },
            });
        }
    },

    async deleteUser(session) {
        const userId = session.user?.id;
        const storeHash = getStoreHash(session);

        if (!userId || !storeHash) return;

        await prisma.storeUser.deleteMany({
            where: {
                storeHash,
                userId,
            },
        });
    },

    async hasStoreUser(storeHash, userId) {
        if (!storeHash || !userId) return false;

        const storeUser = await prisma.storeUser.findFirst({
            where: {
                storeHash,
                userId: Number(userId),
            },
            select: { id: true },
        });

        return Boolean(storeUser);
    },

    async getStoreToken(storeHash) {
        if (!storeHash) return null;

        const store = await prisma.store.findUnique({
            where: { storeHash },
            select: { accessToken: true },
        });

        if (!store?.accessToken) {
            return null;
        }

        return decryptAccessToken(store.accessToken);
    },

    async revokeStore(session) {
        const storeHash = getStoreHash(session);

        if (!storeHash) return;

        await prisma.$transaction([
            prisma.store.updateMany({
                where: { storeHash },
                data: {
                    accessToken: null,
                    adminId: null,
                    scope: null,
                    uninstalledAt: new Date(),
                },
            }),
            prisma.storeUser.deleteMany({
                where: { storeHash },
            }),
        ]);
    },
};

export default db;

/**
 * Billing webhooks may arrive after install/load, so API routes lazily materialize
 * the free-plan row the first time a store needs it.
 */
export async function getOrCreatePlan(storeHash: string): Promise<Plan> {
    return prisma.plan.upsert({
        where: { storeHash },
        create: { storeHash },
        update: {},
    });
}

/**
 * Free-plan usage is enforced server-side; increment only after a successful publish.
 */
export async function incrementDuplicateCount(storeHash: string): Promise<Plan> {
    return prisma.plan.update({
        where: { storeHash },
        data: { duplicateCount: { increment: 1 } },
    });
}

/**
 * Sets the explicit channel allowlist for a paid plan. The array is validated by the
 * caller to not exceed the plan's channelCount before this is invoked.
 */
export async function setActivatedChannels(storeHash: string, channelIds: number[]): Promise<Plan> {
    return prisma.plan.update({
        where: { storeHash },
        data: { activatedChannelIds: normalizeChannelIds(channelIds) },
    });
}

/**
 * Locks the free plan to a specific channel on first successful duplication. Subsequent
 * calls are no-ops if the channel is already locked (avoids a read-then-write race by
 * using a conditional update).
 */
export async function lockFreeChannel(storeHash: string, channelId: number): Promise<void> {
    await prisma.plan.updateMany({
        where: { storeHash, tier: 'free', lockedChannelId: null },
        data: { lockedChannelId: channelId },
    });
}

/**
 * Legacy helper retained for tests and callers that need a simple entitlement check
 * without loading the full plan payload.
 */
export async function canDuplicate(
    storeHash: string,
): Promise<{ allowed: boolean; remaining: number }> {
    const plan = await getOrCreatePlan(storeHash);

    if (plan.tier !== 'free') {
        return { allowed: true, remaining: Infinity };
    }

    const limit = 5;
    const remaining = Math.max(0, limit - plan.duplicateCount);
    return { allowed: remaining > 0, remaining };
}

/**
 * Appends a durable audit trail for both successful and failed copy attempts.
 */
export async function logDuplication(data: CreateDuplicationLog): Promise<DuplicationLog> {
    return prisma.duplicationLog.create({ data });
}

/**
 * History is stored newest-first because the UI never paginates backward today and
 * the most recent copy attempts are the ones users inspect first.
 * channelId filters to the merchant's currently selected storefront channel.
 */
export interface DuplicationHistoryFilters {
    /** Only return entries with this status ('success' | 'failed'). Omit for all. */
    status?: string;
    /** Only return entries created within the last N days. Omit for all time. */
    days?: number;
}

/**
 * Returns the duplication history for a store scoped to a specific channel.
 * Supports optional status and date range filters so merchants can find specific operations.
 */
export async function getDuplicationHistory(
    storeHash: string,
    channelId: number,
    limit = 50,
    filters: DuplicationHistoryFilters = {},
): Promise<DuplicationLog[]> {
    const since = filters.days && filters.days > 0
        ? (() => { const d = new Date(); d.setDate(d.getDate() - filters.days!); return d; })()
        : undefined;

    return prisma.duplicationLog.findMany({
        where: {
            storeHash,
            channelId,
            ...(filters.status ? { status: filters.status } : {}),
            ...(since ? { createdAt: { gte: since } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
    });
}

export async function getStoreBillingIdentity(storeHash: string): Promise<{
    merchantAccountUuid: string | null;
    storeHash: string;
    subscriptionId: string | null;
}> {
    const store = await prisma.store.findUnique({
        where: { storeHash },
        select: {
            merchantAccountUuid: true,
            storeHash: true,
            plan: {
                select: {
                    subscriptionId: true,
                },
            },
        },
    });

    return {
        merchantAccountUuid: store?.merchantAccountUuid ?? null,
        storeHash,
        subscriptionId: store?.plan?.subscriptionId ?? null,
    };
}

export async function setStoreMerchantAccountUuid(
    storeHash: string,
    merchantAccountUuid: string,
): Promise<void> {
    await prisma.store.update({
        where: { storeHash },
        data: { merchantAccountUuid },
    });
}

export async function createBillingChange(data: {
    billingInterval?: string;
    currencyCode?: string;
    effectiveAt?: Date | null;
    kind: string;
    quotedAmount: number;
    redirectNonce: string;
    status: string;
    storeHash: string;
    targetChannelIds: number[];
    targetSubscriptionId?: string | null;
    targetTier?: string | null;
}): Promise<BillingChange> {
    return prisma.billingChange.create({
        data: {
            billingInterval: data.billingInterval ?? 'MONTH',
            currencyCode: data.currencyCode ?? 'USD',
            effectiveAt: data.effectiveAt ?? null,
            kind: data.kind,
            quotedAmount: data.quotedAmount,
            redirectNonce: data.redirectNonce,
            status: data.status,
            storeHash: data.storeHash,
            targetChannelIds: normalizeChannelIds(data.targetChannelIds),
            targetSubscriptionId: data.targetSubscriptionId ?? null,
            targetTier: data.targetTier ?? null,
        },
    });
}

export async function markBillingChangeCheckout(
    id: number,
    checkout: { checkoutId: string; checkoutUrl: string },
): Promise<BillingChange> {
    return prisma.billingChange.update({
        where: { id },
        data: {
            checkoutId: checkout.checkoutId,
            checkoutUrl: checkout.checkoutUrl,
            status: 'pending_checkout',
        },
    });
}

export async function getBillingChangeByNonce(redirectNonce: string): Promise<BillingChange | null> {
    return prisma.billingChange.findUnique({ where: { redirectNonce } });
}

export async function getPendingBillingChangeForStore(storeHash: string): Promise<BillingChange | null> {
    return prisma.billingChange.findFirst({
        where: {
            storeHash,
            status: {
                in: ['pending_checkout', 'pending_effective_date'],
            },
        },
        orderBy: { createdAt: 'desc' },
    });
}

export async function listDueBillingChanges(now = new Date()): Promise<BillingChange[]> {
    return prisma.billingChange.findMany({
        where: {
            status: 'pending_effective_date',
            effectiveAt: {
                lte: now,
            },
        },
        orderBy: { effectiveAt: 'asc' },
    });
}

export async function completeBillingChange(id: number): Promise<BillingChange> {
    return prisma.billingChange.update({
        where: { id },
        data: {
            completedAt: new Date(),
            status: 'completed',
        },
    });
}

export async function abandonBillingChange(id: number, reason: string): Promise<BillingChange> {
    return prisma.billingChange.update({
        where: { id },
        data: {
            failureReason: reason,
            status: 'abandoned',
        },
    });
}

export async function failBillingChange(id: number, reason: string): Promise<BillingChange> {
    return prisma.billingChange.update({
        where: { id },
        data: {
            failureReason: reason,
            status: 'failed',
        },
    });
}

// ── Restore points ────────────────────────────────────────────────────────────

/** Maximum snapshots kept per (storeHash, channelId, templateFile, entityId). */
const RESTORE_POINT_LIMIT = 10;

/** Application-level cap: reject snapshots larger than this to avoid bloating the DB. */
export const RESTORE_POINT_MAX_BYTES = 500_000;

export interface CreateRestorePointData {
    storeHash: string;
    channelId: number;
    templateFile: string;
    entityId?: string | null;
    pageLabel?: string | null;
    widgetCount: number;
    regionsJson: string;
    trigger: 'pre_duplicate' | 'manual';
}

/**
 * Persists a new restore point and prunes the oldest entries for the same page
 * key so the table doesn't grow unboundedly. Both operations run in a transaction
 * so a failed prune never silently orphans the new row.
 */
export async function createRestorePoint(data: CreateRestorePointData): Promise<RestorePoint> {
    return prisma.$transaction(async (tx) => {
        const point = await tx.restorePoint.create({ data });

        // Find and delete any rows beyond the retention limit for this page key.
        const oldest = await tx.restorePoint.findMany({
            where: {
                storeHash: data.storeHash,
                channelId: data.channelId,
                templateFile: data.templateFile,
                entityId: data.entityId ?? null,
            },
            orderBy: { createdAt: 'desc' },
            skip: RESTORE_POINT_LIMIT,
            select: { id: true },
        });

        if (oldest.length > 0) {
            await tx.restorePoint.deleteMany({
                where: { id: { in: oldest.map((r) => r.id) } },
            });
        }

        return point;
    });
}

/**
 * Lists restore points for a store + channel, newest first. Excludes the heavy
 * `regionsJson` column so the list endpoint stays fast.
 */
export async function getRestorePoints(
    storeHash: string,
    channelId: number,
    limit = 50,
): Promise<Omit<RestorePoint, 'regionsJson'>[]> {
    return prisma.restorePoint.findMany({
        where: { storeHash, channelId },
        orderBy: { createdAt: 'desc' },
        take: limit,
        omit: { regionsJson: true },
    });
}

/**
 * Fetches a single restore point by id including the full regionsJson.
 * The caller must verify the storeHash matches the session before using the payload.
 */
export async function getRestorePointById(id: number): Promise<RestorePoint | null> {
    return prisma.restorePoint.findUnique({ where: { id } });
}

// ── Billing changes ───────────────────────────────────────────────────────────

export async function clearPendingBillingChanges(storeHash: string): Promise<Prisma.BatchPayload> {
    return prisma.billingChange.updateMany({
        where: {
            storeHash,
            status: {
                in: ['pending_checkout', 'pending_effective_date'],
            },
        },
        data: {
            completedAt: new Date(),
            status: 'completed',
        },
    });
}

export async function updatePlanBillingState(
    storeHash: string,
    data: {
        activatedChannelIds?: number[];
        billingInterval?: string | null;
        billingStatus?: string;
        cancelScheduledAt?: Date | null;
        catalogVersion?: string | null;
        channelCount?: number;
        currencyCode?: string | null;
        currentPeriodEnd?: Date | null;
        entitlementsJson?: Prisma.InputJsonValue | null;
        priceCents?: number | null;
        providerProductLevel?: string | null;
        reconciliationStatus?: string | null;
        subscriptionId?: string | null;
        tier?: string;
        trialEndsAt?: Date | null;
    },
): Promise<Plan> {
    const update: Prisma.PlanUpdateInput = {};

    if (data.activatedChannelIds !== undefined) {
        update.activatedChannelIds = normalizeChannelIds(data.activatedChannelIds);
    }
    if (data.billingInterval !== undefined) update.billingInterval = data.billingInterval;
    if (data.billingStatus !== undefined) update.billingStatus = data.billingStatus;
    if (data.cancelScheduledAt !== undefined) update.cancelScheduledAt = data.cancelScheduledAt;
    if (data.catalogVersion !== undefined) update.catalogVersion = data.catalogVersion;
    if (data.channelCount !== undefined) update.channelCount = data.channelCount;
    if (data.currencyCode !== undefined) update.currencyCode = data.currencyCode;
    if (data.currentPeriodEnd !== undefined) update.currentPeriodEnd = data.currentPeriodEnd;
    if (data.entitlementsJson !== undefined) {
        update.entitlementsJson = data.entitlementsJson === null ? Prisma.JsonNull : data.entitlementsJson;
    }
    if (data.priceCents !== undefined) update.priceCents = data.priceCents;
    if (data.providerProductLevel !== undefined) update.providerProductLevel = data.providerProductLevel;
    if (data.reconciliationStatus !== undefined) update.reconciliationStatus = data.reconciliationStatus;
    if (data.subscriptionId !== undefined) update.subscriptionId = data.subscriptionId;
    if (data.tier !== undefined) update.tier = data.tier;
    if (data.trialEndsAt !== undefined) update.trialEndsAt = data.trialEndsAt;

    return prisma.plan.update({
        where: { storeHash },
        data: update,
    });
}
