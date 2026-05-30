import prisma from './prisma';
import { decryptAccessToken, encryptAccessToken } from './encryption';
import { normalizeChannelIds } from './utils';
import { Db, SessionProps } from '../types';
import { Prisma } from '@/lib/generated/prisma/client';
import type { BillingChange, Plan } from '@/lib/generated/prisma/client';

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
            prisma.widgetPlacement.deleteMany({
                where: { storeHash },
            }),
            prisma.channelTemplate.deleteMany({
                where: { storeHash },
            }),
            prisma.storeWidgetTemplate.deleteMany({
                where: { storeHash },
            }),
            prisma.merchantWidgetTemplate.deleteMany({
                where: { storeHash },
            }),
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
        cancelReminderSentAt?: Date | null;
        lastTrialReminderSentAt?: Date | null;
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
    if (data.cancelReminderSentAt !== undefined) update.cancelReminderSentAt = data.cancelReminderSentAt;
    // Allow callers to explicitly reset this so a returning trialing merchant gets a fresh reminder.
    if (data.lastTrialReminderSentAt !== undefined) update.lastTrialReminderSentAt = data.lastTrialReminderSentAt;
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
