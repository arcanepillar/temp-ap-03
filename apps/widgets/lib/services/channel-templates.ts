import prisma from '@/lib/prisma';
import { bigcommerceClient } from '@/lib/auth';
import { createHttpError } from '@/lib/http-core';
import { buildBcTemplatePayload } from '@/lib/services/admin-templates';
import { getMaxEnabledTemplates } from '@/lib/services/plan-enforcer';
import type { ChannelTemplate, StoreWidgetTemplate } from '@/lib/generated/prisma/client';

interface UpdateStoreTemplateOptions {
    createNewVersion?: boolean;
}

// ── Template visibility ───────────────────────────────────────────────────────

const TIER_RANK: Record<string, number> = { free: 0, starter: 1, pro: 2, plus: 3 };

/**
 * Returns all admin templates the store's plan can see, annotated with the
 * enabled state for the requested channel.
 */
export async function listTemplatesForChannel(storeHash: string, channelId: number, planTier: string) {
    const storeRank = TIER_RANK[planTier] ?? 0;

    const templates = await prisma.widgetTemplate.findMany({
        where: { isActive: true },
        include: {
            configs: {
                where: { isActive: true },
                orderBy: { id: 'asc' },
                include: {
                    _count: {
                        select: {
                            placements: { where: { storeHash, channelId } },
                        },
                    },
                },
            },
            channelTemplates: { where: { storeHash, channelId } },
            storeInstances: { where: { storeHash } },
        },
        orderBy: { createdAt: 'asc' },
    });

    return templates.map((t) => {
        const channelTemplate = t.channelTemplates[0];
        const storeInstance = t.storeInstances[0];
        const storeVersion = storeInstance?.version ?? null;
        const updateAvailable = Boolean(channelTemplate?.enabled && storeVersion !== null && storeVersion < t.version);
        const configs = t.configs.map((config) => {
            const cleanConfig = { ...config };
            delete (cleanConfig as { _count?: unknown })._count;
            return cleanConfig;
        });
        const placementCount = t.configs.reduce(
            (total, config) => total + (config._count?.placements ?? 0),
            0,
        );

        return {
            ...t,
            configs,
            locked: (TIER_RANK[t.minTier] ?? 0) > storeRank,
            enabled: channelTemplate?.enabled ?? false,
            placementCount,
            storeVersion,
            updateAvailable,
            storeUpdateAttemptAt: storeInstance?.lastUpdateAttemptAt ?? null,
            storeUpdateError: storeInstance?.lastUpdateError ?? null,
            channelTemplates: undefined,
            storeInstances: undefined,
        };
    });
}

// ── Enable / disable ──────────────────────────────────────────────────────────

/**
 * Enables a template for a channel. On first enable for the store, provisions the
 * widget template in the merchant's BC store via the Widgets API and stores the UUID.
 * Subsequent channel enables reuse the existing bcTemplateUuid.
 *
 * Enforces two plan gates before provisioning:
 * 1. Premium gate — templates with minTier="pro" require Pro+ plan.
 * 2. Enable limit — stores cannot exceed maxEnabledTemplates for their tier.
 */
export async function enableTemplate(
    storeHash: string,
    channelId: number,
    widgetTemplateId: number,
    accessToken: string,
    planTier: string,
): Promise<ChannelTemplate> {
    const template = await prisma.widgetTemplate.findUnique({ where: { id: widgetTemplateId } });
    if (!template) throw createHttpError(404, 'Widget template not found.');

    // Premium gate: templates marked minTier="pro" require Pro or Plus.
    if ((TIER_RANK[template.minTier] ?? 0) > (TIER_RANK[planTier] ?? 0)) {
        throw createHttpError(403, 'This template requires a Pro plan or higher.');
    }

    // Enable limit: count enabled templates across all channels for this store and
    // compare against the plan ceiling. Counts store-wide (not per-channel) so
    // merchants can't bypass the limit by spreading enables across channels.
    const maxEnabled = getMaxEnabledTemplates(planTier);
    if (maxEnabled !== null) {
        const enabledCount = await prisma.channelTemplate.count({
            where: { storeHash, enabled: true, widgetTemplateId: { not: widgetTemplateId } },
        });
        if (enabledCount >= maxEnabled) {
            throw createHttpError(
                403,
                `Your plan allows a maximum of ${maxEnabled} enabled templates. Disable one to enable another, or upgrade your plan.`,
            );
        }
    }

    // Provision the BC template for this store if not already done.
    // channel_id is required so Page Builder shows the template in the correct channel.
    await ensureStoreWidgetTemplate(
        storeHash,
        channelId,
        widgetTemplateId,
        buildBcTemplatePayload(template),
        template.version,
        accessToken,
    );

    return prisma.channelTemplate.upsert({
        where: { storeHash_channelId_widgetTemplateId: { storeHash, channelId, widgetTemplateId } },
        create: { storeHash, channelId, widgetTemplateId, enabled: true },
        update: { enabled: true },
    });
}

export async function disableTemplate(
    storeHash: string,
    channelId: number,
    widgetTemplateId: number,
    accessToken: string,
): Promise<ChannelTemplate> {
    const enabledOtherChannelCount = await prisma.channelTemplate.count({
        where: { storeHash, widgetTemplateId, enabled: true, channelId: { not: channelId } },
    });

    if (enabledOtherChannelCount === 0) {
        await deleteStoreWidgetTemplate(storeHash, widgetTemplateId, accessToken);
    }

    return prisma.channelTemplate.upsert({
        where: { storeHash_channelId_widgetTemplateId: { storeHash, channelId, widgetTemplateId } },
        create: { storeHash, channelId, widgetTemplateId, enabled: false },
        update: { enabled: false },
    });
}

export async function updateStoreWidgetTemplate(
    storeHash: string,
    channelId: number,
    widgetTemplateId: number,
    accessToken: string,
    options: UpdateStoreTemplateOptions = {},
): Promise<StoreWidgetTemplate> {
    const template = await prisma.widgetTemplate.findUnique({ where: { id: widgetTemplateId } });
    if (!template) throw createHttpError(404, 'Widget template not found.');

    const channelTemplate = await prisma.channelTemplate.findUnique({
        where: { storeHash_channelId_widgetTemplateId: { storeHash, channelId, widgetTemplateId } },
    });
    if (!channelTemplate?.enabled) {
        throw createHttpError(409, 'Template is not enabled for this channel.');
    }

    const storeTemplate = await prisma.storeWidgetTemplate.findUnique({
        where: { storeHash_widgetTemplateId: { storeHash, widgetTemplateId } },
    });
    if (!storeTemplate) {
        throw createHttpError(409, 'Template has not been provisioned for this store. Enable it first.');
    }

    if (storeTemplate.version >= template.version) return storeTemplate;

    const attemptedAt = new Date();
    const bc = bigcommerceClient(accessToken, storeHash);
    try {
        await bc.put(`/content/widget-templates/${storeTemplate.bcTemplateUuid}`, {
            ...buildBcTemplatePayload(template),
            create_new_version: options.createNewVersion ?? false,
        });
    } catch (error) {
        await recordStoreTemplateUpdateFailure(
            storeHash,
            widgetTemplateId,
            attemptedAt,
            getUpdateErrorMessage(error),
        );
        throw error;
    }

    return prisma.storeWidgetTemplate.update({
        where: { storeHash_widgetTemplateId: { storeHash, widgetTemplateId } },
        data: {
            version: template.version,
            lastUpdateAttemptAt: attemptedAt,
            lastUpdateError: null,
        },
    });
}

// ── BC provisioning ───────────────────────────────────────────────────────────

/**
 * Creates the widget template in the merchant's BC store on first enable and stores
 * the resulting UUID.
 *
 * channel_id is included in the BC POST so the template appears in Page Builder for
 * the correct channel — without it BC defaults to channel 1 only.
 *
 * If a local UUID row already exists, we verify the template still exists in BC.
 * A 404 from BC means the template was deleted externally (e.g. directly in Page Builder
 * or by a previous app uninstall). In that case we delete the stale local row and
 * re-provision so the template appears in Page Builder again.
 */
async function ensureStoreWidgetTemplate(
    storeHash: string,
    channelId: number,
    widgetTemplateId: number,
    bcTemplatePayload: object,
    templateVersion: number,
    accessToken: string,
): Promise<StoreWidgetTemplate> {
    const existing = await prisma.storeWidgetTemplate.findUnique({
        where: { storeHash_widgetTemplateId: { storeHash, widgetTemplateId } },
    });

    if (existing) {
        // Verify the UUID still exists in BC. If BC returns 404 the template was removed
        // externally — clear the stale row and fall through to re-provision.
        const bc = bigcommerceClient(accessToken, storeHash);
        let stillExists = true;
        try {
            await bc.get(`/content/widget-templates/${existing.bcTemplateUuid}`);
        } catch (err) {
            if (getBigCommerceStatus(err) === 404) {
                stillExists = false;
                await prisma.storeWidgetTemplate.delete({
                    where: { storeHash_widgetTemplateId: { storeHash, widgetTemplateId } },
                });
            } else {
                // Non-404 errors (network, auth) should not block the enable flow silently.
                throw err;
            }
        }
        if (stillExists) return existing;
    }

    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.post('/content/widget-templates', {
        ...bcTemplatePayload,
        channel_id: channelId,
    }) as {
        data: { uuid: string };
    };
    const bcTemplateUuid = res.data.uuid;

    return prisma.storeWidgetTemplate.create({
        data: { storeHash, widgetTemplateId, bcTemplateUuid, version: templateVersion },
    });
}

/**
 * Removes the store-scoped BC widget template once the app no longer has it enabled
 * for any channel. BC templates are store-scoped, so per-channel disables cannot
 * hide them from Page Builder unless the last enabled channel deprovisions the UUID.
 */
async function deleteStoreWidgetTemplate(
    storeHash: string,
    widgetTemplateId: number,
    accessToken: string,
): Promise<void> {
    const existing = await prisma.storeWidgetTemplate.findUnique({
        where: { storeHash_widgetTemplateId: { storeHash, widgetTemplateId } },
    });
    if (!existing) return;

    const bc = bigcommerceClient(accessToken, storeHash);
    try {
        await bc.delete(`/content/widget-templates/${existing.bcTemplateUuid}`);
    } catch (error) {
        if (getBigCommerceStatus(error) !== 404) {
            throw error;
        }
        // If BC already removed the template, the local UUID mapping is stale and
        // should still be cleared so the next enable provisions a fresh template.
    }

    await prisma.storeWidgetTemplate.delete({
        where: { storeHash_widgetTemplateId: { storeHash, widgetTemplateId } },
    });
}

function getBigCommerceStatus(error: unknown) {
    if (!error || typeof error !== 'object') return undefined;

    const candidate = error as {
        response?: { status?: unknown };
        status?: unknown;
        statusCode?: unknown;
    };
    const status = candidate.response?.status ?? candidate.status ?? candidate.statusCode;

    return typeof status === 'number' ? status : undefined;
}

async function recordStoreTemplateUpdateFailure(
    storeHash: string,
    widgetTemplateId: number,
    attemptedAt: Date,
    message: string,
) {
    await prisma.storeWidgetTemplate.update({
        where: { storeHash_widgetTemplateId: { storeHash, widgetTemplateId } },
        data: {
            lastUpdateAttemptAt: attemptedAt,
            lastUpdateError: message,
        },
    }).catch(() => {
        // Preserve the original BigCommerce error if recording retry metadata fails.
    });
}

function getUpdateErrorMessage(error: unknown) {
    if (error && typeof error === 'object' && 'message' in error &&
        typeof (error as { message: unknown }).message === 'string') {
        return (error as { message: string }).message;
    }
    const status = getBigCommerceStatus(error);
    return status ? `BigCommerce update failed with status ${status}.` : 'BigCommerce update failed.';
}
