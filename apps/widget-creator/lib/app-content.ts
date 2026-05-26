/**
 * @module app-content
 *
 * Loads and normalises CMS-sourced marketing content (banners and promotions)
 * for display inside the embedded app. All CMS data is fetched server-side at
 * request time with a short timeout so a slow CMS never blocks rendering.
 *
 * Content is filtered by campaign eligibility keys before being handed to the
 * client so the client never needs to know which campaigns a store qualifies for.
 */
import { getAppContent, type AppBanner, type AppPromotion } from '@arcane/content-client';
import { logger } from './logger';

export type RenderableBanner = {
    campaignKey: string | null;
    ctaLabel: string | null;
    href: string | null;
    id: string;
    message: string;
    placement: string;
    priority: number;
    title: string;
    tone: 'critical' | 'info' | 'success' | 'warning';
};

export type RenderablePromotion = {
    campaignKey: string | null;
    ctaLabel: string | null;
    description: string;
    endsAt: string | null;
    href: string | null;
    id: string;
    priority: number;
    startsAt: string | null;
    title: string;
};

export type AppMarketingContent = {
    banners: RenderableBanner[];
    cmsAvailable: boolean;
    promotions: RenderablePromotion[];
};

/**
 * Returns a safe empty content object. Used as the fallback when the CMS is
 * unreachable or when CMS_URL is not configured (e.g. local development).
 */
const emptyMarketingContent = (cmsAvailable = false): AppMarketingContent => ({
    banners: [],
    cmsAvailable,
    promotions: [],
});

/** Reads the CMS base URL from env. Falls back to NEXT_PUBLIC_CMS_URL for compatibility. */
const getCmsBaseUrl = () => process.env.CMS_URL || process.env.NEXT_PUBLIC_CMS_URL || '';

/**
 * Coerces a value to a trimmed non-empty string or null.
 * Prevents empty string slots from rendering as visible-but-blank UI elements.
 */
const stringOrNull = (value: unknown): string | null => {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
};

/** Safely coerces CMS numeric fields to finite numbers, defaulting to 0. */
const numberOrZero = (value: unknown): number => (
    typeof value === 'number' && Number.isFinite(value) ? value : 0
);

/**
 * Converts a raw CMS banner into the renderable shape. Returns null when required
 * fields are missing so the caller can safely filter out incomplete records.
 */
const toBanner = (banner: AppBanner): RenderableBanner | null => {
    const title = stringOrNull(banner.title);
    const message = stringOrNull(banner.message);

    if (!title || !message) return null;

    const tone = ['critical', 'info', 'success', 'warning'].includes(banner.tone)
        ? banner.tone
        : 'info';

    return {
        campaignKey: stringOrNull(banner.campaignKey),
        ctaLabel: stringOrNull(banner.ctaLabel),
        href: stringOrNull(banner.href),
        id: String(banner.id),
        message,
        placement: stringOrNull(banner.placement) ?? 'dashboard',
        priority: numberOrZero(banner.priority),
        title,
        tone,
    };
};

/**
 * Converts a raw CMS promotion into the renderable shape. Returns null when
 * required fields are missing so the caller can safely filter out incomplete records.
 */
const toPromotion = (promotion: AppPromotion): RenderablePromotion | null => {
    const title = stringOrNull(promotion.title);
    const description = stringOrNull(promotion.description);

    if (!title || !description) return null;

    return {
        campaignKey: stringOrNull(promotion.campaignKey),
        ctaLabel: stringOrNull(promotion.ctaLabel),
        description,
        endsAt: stringOrNull(promotion.endsAt),
        href: stringOrNull(promotion.href),
        id: String(promotion.id),
        priority: numberOrZero(promotion.priority),
        startsAt: stringOrNull(promotion.startsAt),
        title,
    };
};

/**
 * Returns true when a promotion is within its scheduled window. Promotions
 * with no date bounds are always active. Invalid date strings are treated as
 * absent so a single malformed CMS record cannot block all other promotions.
 */
const isPromotionActive = (promotion: RenderablePromotion, now = new Date()) => {
    const startsAt = promotion.startsAt ? new Date(promotion.startsAt) : null;
    const endsAt = promotion.endsAt ? new Date(promotion.endsAt) : null;

    if (startsAt && !Number.isNaN(startsAt.getTime()) && startsAt > now) return false;
    if (endsAt && !Number.isNaN(endsAt.getTime()) && endsAt < now) return false;

    return true;
};

/** Comparator that sorts renderable items by priority descending (highest first). */
const byPriorityDesc = <T extends { priority: number }>(left: T, right: T) => right.priority - left.priority;

/**
 * Fetches, normalises, and sorts CMS marketing content for the given app slug.
 * Times out after 2 seconds so a slow CMS does not delay server-side renders.
 * Returns empty content if the CMS URL is not configured or the request fails.
 */
export async function loadAppMarketingContent(appSlug: string): Promise<AppMarketingContent> {
    const baseUrl = getCmsBaseUrl();

    if (!baseUrl) return emptyMarketingContent(false);

    try {
        const content = await getAppContent(appSlug, {
            baseUrl,
            timeoutMs: 2000,
        });

        if (!content) return emptyMarketingContent(false);

        return {
            banners: (content.banners ?? [])
                .map(toBanner)
                .filter((banner): banner is RenderableBanner => banner !== null)
                .sort(byPriorityDesc),
            cmsAvailable: true,
            promotions: (content.promotions ?? [])
                .map(toPromotion)
                .filter((promotion): promotion is RenderablePromotion => (
                    promotion !== null && isPromotionActive(promotion)
                ))
                .sort(byPriorityDesc),
        };
    } catch (error) {
        logger.warn({ error }, 'CMS app-content fetch failed');
        return emptyMarketingContent(false);
    }
}

/**
 * Filters pre-loaded marketing content to only the items the current store is
 * eligible to see. Items without a campaignKey are always shown. Items with a
 * campaignKey are only shown when the store appears in `eligibleCampaignKeys`
 * AND eligibility is known (i.e. the Platform API call succeeded). This prevents
 * campaign-gated content from flashing briefly before eligibility resolves.
 */
export function filterAppMarketingContent(
    content: AppMarketingContent,
    {
        eligibleCampaignKeys,
        eligibilityKnown,
    }: {
        eligibleCampaignKeys: string[];
        eligibilityKnown: boolean;
    },
): AppMarketingContent {
    const canShow = (campaignKey: string | null) => (
        !campaignKey || (eligibilityKnown && eligibleCampaignKeys.includes(campaignKey))
    );

    return {
        banners: content.banners.filter((banner) => canShow(banner.campaignKey)),
        cmsAvailable: content.cmsAvailable,
        promotions: content.promotions.filter((promotion) => canShow(promotion.campaignKey)),
    };
}
