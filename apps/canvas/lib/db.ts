/**
 * @module lib/db
 * Prisma persistence helpers for the Canvas app.
 *
 * Organised into sections:
 * 1. `db` object — satisfies the `@arcane/bigcommerce-auth` `Db` interface
 *    (setUser, setStore, setStoreUser, hasStoreUser, getStoreToken, etc.)
 * 2. Plan helpers — lazy materialise plan row, billing state sync
 * 3. Billing helpers — BillingChange lifecycle
 * 4. PageProject helpers — editor project metadata (project JSON lives in R2)
 * 5. StoreSettings helpers — brand token preferences
 *
 * All BC access tokens are AES-256-GCM encrypted before write and decrypted
 * on read. Never store or return a raw BC access token.
 */
import prisma from './prisma';
import { decryptAccessToken, encryptAccessToken } from './encryption';
import { Db, SessionProps } from '../types';
import { Prisma } from '@/lib/generated/prisma/client';
import type { BillingChange, Plan, PageProject, PageRevision, StoreSettings, CustomBlock } from '@/lib/generated/prisma/client';

/** Extracts store hash from OAuth or signed-payload session shapes. */
const getStoreHash = ({ context, store_hash: storeHash, sub }: SessionProps) => {
    if (storeHash) return storeHash;
    const contextString = String(context ?? sub ?? '');
    return contextString.split('/')[1] || '';
};

// ── Auth DB adapter ───────────────────────────────────────────────────────────

/**
 * Satisfies the `BigCommerceAuthDbAdapter` interface required by
 * `@arcane/bigcommerce-auth`. All methods are idempotent so repeated
 * BigCommerce install/load callbacks are safe.
 */
const db: Db = {
    async setUser({ user }) {
        if (!user) return;
        await prisma.user.upsert({
            where: { userId: user.id },
            create: { userId: user.id, email: user.email, username: user.username },
            update: { email: user.email, username: user.username },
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

        // BigCommerce can replay install/load callbacks — only upgrade to admin
        // when the incoming payload proves admin access, never downgrade.
        const existing = await prisma.storeUser.findUnique({
            where: { userId_storeHash: { userId: user.id, storeHash } },
        });

        const isAdmin = Boolean(accessToken) || owner?.id === user.id;

        if (!existing) {
            await prisma.storeUser.create({ data: { isAdmin, storeHash, userId: user.id } });
            return;
        }

        if (isAdmin && !existing.isAdmin) {
            await prisma.storeUser.update({
                where: { userId_storeHash: { userId: user.id, storeHash } },
                data: { isAdmin: true },
            });
        }
    },

    async deleteUser(session) {
        const userId = session.user?.id;
        const storeHash = getStoreHash(session);
        if (!userId || !storeHash) return;

        await prisma.storeUser.deleteMany({ where: { storeHash, userId } });
    },

    async hasStoreUser(storeHash, userId) {
        if (!storeHash || !userId) return false;
        const storeUser = await prisma.storeUser.findFirst({
            where: { storeHash, userId: Number(userId) },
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
        if (!store?.accessToken) return null;
        return decryptAccessToken(store.accessToken);
    },

    async revokeStore(session) {
        const storeHash = getStoreHash(session);
        if (!storeHash) return;

        // Soft-delete: clear sensitive fields but preserve billing history.
        await prisma.$transaction([
            prisma.store.updateMany({
                where: { storeHash },
                data: { accessToken: null, adminId: null, scope: null, uninstalledAt: new Date() },
            }),
            prisma.storeUser.deleteMany({ where: { storeHash } }),
        ]);
    },
};

export default db;

// ── Plan helpers ──────────────────────────────────────────────────────────────

/**
 * Lazily materialises the free-plan row the first time a store needs it.
 * Billing webhooks can arrive before a load event, so this is safe to call
 * from any route that needs entitlement state.
 */
export async function getOrCreatePlan(storeHash: string): Promise<Plan> {
    return prisma.plan.upsert({
        where: { storeHash },
        create: { storeHash },
        update: {},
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
            plan: { select: { subscriptionId: true } },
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
    await prisma.store.update({ where: { storeHash }, data: { merchantAccountUuid } });
}

export async function updatePlanBillingState(
    storeHash: string,
    data: {
        billingInterval?: string | null;
        billingStatus?: string;
        cancelScheduledAt?: Date | null;
        catalogVersion?: string | null;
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
    if (data.billingInterval !== undefined) update.billingInterval = data.billingInterval;
    if (data.billingStatus !== undefined) update.billingStatus = data.billingStatus;
    if (data.cancelScheduledAt !== undefined) update.cancelScheduledAt = data.cancelScheduledAt;
    if (data.catalogVersion !== undefined) update.catalogVersion = data.catalogVersion;
    if (data.currencyCode !== undefined) update.currencyCode = data.currencyCode;
    if (data.currentPeriodEnd !== undefined) update.currentPeriodEnd = data.currentPeriodEnd;
    if (data.entitlementsJson !== undefined) {
        update.entitlementsJson = data.entitlementsJson === null
            ? Prisma.JsonNull
            : data.entitlementsJson;
    }
    if (data.priceCents !== undefined) update.priceCents = data.priceCents;
    if (data.providerProductLevel !== undefined) update.providerProductLevel = data.providerProductLevel;
    if (data.reconciliationStatus !== undefined) update.reconciliationStatus = data.reconciliationStatus;
    if (data.subscriptionId !== undefined) update.subscriptionId = data.subscriptionId;
    if (data.tier !== undefined) update.tier = data.tier;
    if (data.trialEndsAt !== undefined) update.trialEndsAt = data.trialEndsAt;

    return prisma.plan.update({ where: { storeHash }, data: update });
}

// ── BillingChange helpers ─────────────────────────────────────────────────────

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
            targetChannelIds: data.targetChannelIds,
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
        data: { checkoutId: checkout.checkoutId, checkoutUrl: checkout.checkoutUrl, status: 'pending_checkout' },
    });
}

export async function getBillingChangeByNonce(redirectNonce: string): Promise<BillingChange | null> {
    return prisma.billingChange.findUnique({ where: { redirectNonce } });
}

export async function getPendingBillingChangeForStore(storeHash: string): Promise<BillingChange | null> {
    return prisma.billingChange.findFirst({
        where: { storeHash, status: { in: ['pending_checkout', 'pending_effective_date'] } },
        orderBy: { createdAt: 'desc' },
    });
}

export async function completeBillingChange(id: number): Promise<BillingChange> {
    return prisma.billingChange.update({
        where: { id },
        data: { completedAt: new Date(), status: 'completed' },
    });
}

export async function abandonBillingChange(id: number, reason: string): Promise<BillingChange> {
    return prisma.billingChange.update({
        where: { id },
        data: { failureReason: reason, status: 'abandoned' },
    });
}

export async function failBillingChange(id: number, reason: string): Promise<BillingChange> {
    return prisma.billingChange.update({
        where: { id },
        data: { failureReason: reason, status: 'failed' },
    });
}

export async function clearPendingBillingChanges(storeHash: string): Promise<Prisma.BatchPayload> {
    return prisma.billingChange.updateMany({
        where: { storeHash, status: { in: ['pending_checkout', 'pending_effective_date'] } },
        data: { completedAt: new Date(), status: 'completed' },
    });
}

// ── PageProject helpers ───────────────────────────────────────────────────────

/**
 * Finds the editor project record for a BC page, or null if this page has never
 * been opened in Canvas. The caller uses this to determine whether to fetch from
 * R2 or offer an "Import existing HTML" flow.
 */
export async function getPageProject(
    storeHash: string,
    channelId: number,
    bcPageId: string,
): Promise<PageProject | null> {
    return prisma.pageProject.findUnique({
        where: { storeHash_channelId_bcPageId: { storeHash, channelId, bcPageId } },
    });
}

/**
 * Lists Canvas project metadata for all pages in one channel.
 * Used by the page picker to enrich BigCommerce page rows without fetching each
 * project individually, keeping the picker to one BC API call and one DB query.
 */
export async function listPageProjectsForChannel(
    storeHash: string,
    channelId: number,
): Promise<Array<Pick<
    PageProject,
    | 'bcPageId'
    | 'currentRevision'
    | 'lastPublishedAt'
    | 'latestQualityReportJson'
    | 'productDataStaleAt'
    | 'status'
>>> {
    return prisma.pageProject.findMany({
        where: { storeHash, channelId },
        select: {
            bcPageId: true,
            currentRevision: true,
            lastPublishedAt: true,
            latestQualityReportJson: true,
            productDataStaleAt: true,
            status: true,
        },
    });
}

/**
 * Upserts the project metadata record after a successful save+publish.
 * Increments currentRevision on every call so revision history stays consistent.
 */
export async function upsertPageProject(data: {
    storeHash: string;
    channelId: number;
    bcPageId: string;
    r2Key: string;
    checksum: string;
    latestQualityReportJson?: Prisma.InputJsonValue;
    status?: string;
}): Promise<PageProject> {
    const existing = await getPageProject(data.storeHash, data.channelId, data.bcPageId);

    if (existing) {
        return prisma.pageProject.update({
            where: { id: existing.id },
            data: {
                r2Key: data.r2Key,
                checksum: data.checksum,
                currentRevision: { increment: 1 },
                status: data.status ?? 'published',
                lastPublishedAt: new Date(),
                // Re-publish bakes fresh product data — clear the stale flag.
                productDataStaleAt: null,
                latestQualityReportJson: data.latestQualityReportJson,
            },
        });
    }

    return prisma.pageProject.create({
        data: {
            storeHash: data.storeHash,
            channelId: data.channelId,
            bcPageId: data.bcPageId,
            r2Key: data.r2Key,
            checksum: data.checksum,
            status: data.status ?? 'published',
            lastPublishedAt: new Date(),
            latestQualityReportJson: data.latestQualityReportJson,
        },
    });
}

/**
 * Creates the metadata row for a newly published Canvas page.
 * Called only after the project JSON has been copied to its canonical R2 key
 * and the BigCommerce page body has been updated successfully.
 */
export async function createPageProject(data: {
    storeHash: string;
    channelId: number;
    bcPageId: string;
    projectId: string;
    revision: number;
    r2Key: string;
    checksum: string;
    latestQualityReportJson?: Prisma.InputJsonValue;
    status?: string;
}): Promise<PageProject> {
    return prisma.pageProject.create({
        data: {
            storeHash: data.storeHash,
            channelId: data.channelId,
            bcPageId: data.bcPageId,
            projectId: data.projectId,
            currentRevision: data.revision,
            r2Key: data.r2Key,
            checksum: data.checksum,
            status: data.status ?? 'published',
            lastPublishedAt: new Date(),
            latestQualityReportJson: data.latestQualityReportJson,
        },
    });
}

/**
 * Records a successful re-publish for an existing project.
 * The caller supplies the exact revision number used in the BC marker so the
 * database, marker, and R2 snapshot cannot drift apart.
 */
export async function updatePageProjectPublished(data: {
    id: number;
    revision: number;
    r2Key: string;
    checksum: string;
    latestQualityReportJson?: Prisma.InputJsonValue;
    status?: string;
}): Promise<PageProject> {
    return prisma.pageProject.update({
        where: { id: data.id },
        data: {
            currentRevision: data.revision,
            r2Key: data.r2Key,
            checksum: data.checksum,
            status: data.status ?? 'published',
            lastPublishedAt: new Date(),
            productDataStaleAt: null,
            latestQualityReportJson: data.latestQualityReportJson,
        },
    });
}

/**
 * Appends a revision record after a successful save. Prunes oldest revisions
 * once the per-tier limit is exceeded, running both operations in a transaction.
 *
 * Retention limits by tier: Free 0, Starter 5, Growth 10, Pro/Agency 20.
 * Passing `retentionLimit = 0` skips revision creation entirely (Free tier).
 */
export async function appendPageRevision(
    projectId: string,
    revision: number,
    r2Key: string,
    retentionLimit: number,
    note?: string,
): Promise<PageRevision | null> {
    if (retentionLimit === 0) return null;

    return prisma.$transaction(async (tx) => {
        const created = await tx.pageRevision.create({
            data: { projectId, revision, r2Key, note: note ?? null },
        });

        // Prune oldest revisions beyond the retention limit.
        const oldest = await tx.pageRevision.findMany({
            where: { projectId },
            orderBy: { publishedAt: 'desc' },
            skip: retentionLimit,
            select: { id: true },
        });

        if (oldest.length > 0) {
            await tx.pageRevision.deleteMany({ where: { id: { in: oldest.map((r) => r.id) } } });
        }

        return created;
    });
}

/**
 * Lists saved revisions for a project, newest first.
 * Excludes r2Key from the list response — the client fetches it per-revision when restoring.
 */
export async function listPageRevisions(
    projectId: string,
): Promise<Omit<PageRevision, 'r2Key'>[]> {
    return prisma.pageRevision.findMany({
        where: { projectId },
        orderBy: { publishedAt: 'desc' },
        omit: { r2Key: true },
    });
}

export async function getPageRevision(projectId: string, revision: number): Promise<PageRevision | null> {
    return prisma.pageRevision.findUnique({
        where: { projectId_revision: { projectId, revision } },
    });
}

/**
 * Updates the merchant-visible note label on a revision.
 * Note is capped at 80 characters server-side to prevent oversized labels.
 */
export async function updatePageRevisionNote(
    projectId: string,
    revision: number,
    note: string,
): Promise<PageRevision | null> {
    const trimmed = note.trim().slice(0, 80);
    const updated = await prisma.pageRevision.updateMany({
        where: { projectId, revision },
        data: { note: trimmed || null },
    });
    if (updated.count === 0) return null;
    return prisma.pageRevision.findUnique({
        where: { projectId_revision: { projectId, revision } },
    });
}

// ── StoreSettings helpers ─────────────────────────────────────────────────────

export async function getOrCreateStoreSettings(storeHash: string): Promise<StoreSettings> {
    return prisma.storeSettings.upsert({
        where: { storeHash },
        create: { storeHash },
        update: {},
    });
}

type StoreSettingsData = {
    brandColor?: string | null;
    brandFont?: string | null;
    customCss?: string | null;
    designTokensJson?: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
    logoUrl?: string | null;
    storefrontUrl?: string | null;
};

export async function updateStoreSettings(
    storeHash: string,
    data: StoreSettingsData,
): Promise<StoreSettings> {
    return prisma.storeSettings.upsert({
        where: { storeHash },
        create: { storeHash, ...data },
        update: data,
    });
}

/** Alias used by the install/load bootstrap to set individual fields without overwriting others. */
export const upsertStoreSettings = updateStoreSettings;

// ── CustomBlock helpers ───────────────────────────────────────────────────────

export async function listCustomBlocks(storeHash: string): Promise<CustomBlock[]> {
    return prisma.customBlock.findMany({
        where: { storeHash },
        orderBy: { createdAt: 'desc' },
    });
}

export async function createCustomBlock(data: {
    storeHash: string;
    name: string;
    r2Key: string;
    thumbnail?: string;
}): Promise<CustomBlock> {
    return prisma.customBlock.create({ data });
}

export async function deleteCustomBlock(id: number, storeHash: string): Promise<void> {
    // Verify ownership before delete — never trust client-supplied IDs alone.
    await prisma.customBlock.deleteMany({ where: { id, storeHash } });
}

/**
 * Marks all published PageProjects for a store as having stale product data.
 * Called when a `store/product/updated` BC webhook fires. The editor UI reads
 * `productDataStaleAt` and shows a "Product data may be outdated" warning with
 * a "Refresh data" CTA. Cleared automatically on the next save/re-publish.
 */
export async function markPageProjectsStale(storeHash: string): Promise<void> {
    await prisma.pageProject.updateMany({
        where: {
            storeHash,
            status: 'published',
            productDataStaleAt: null,
        },
        data: { productDataStaleAt: new Date() },
    });
}

// ── Plan enforcement helpers ──────────────────────────────────────────────────

/**
 * Returns the number of distinct BC pages a store has ever saved in Canvas.
 * Used to enforce per-tier page limits before allowing a new page to be saved.
 *
 * Only counts rows that exist (i.e. have been saved at least once) — pages that
 * were opened but never published do not count against the limit.
 */
export async function countPageProjects(storeHash: string): Promise<number> {
    return prisma.pageProject.count({ where: { storeHash } });
}
