/**
 * @module app-content
 * Fetches and normalises in-app marketing content (banners, promotions) from
 * the shared Payload CMS via the `@arcane/content-client` SDK.
 *
 * All CMS calls are best-effort with a 2-second timeout; when the CMS is
 * unreachable the module returns an empty content object and the UI degrades
 * gracefully. Campaign-keyed content is only shown to stores that have been
 * verified as eligible by the Platform API (e.g. stores on a trial or stores
 * that recently upgraded), controlled by `filterAppMarketingContent`.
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

/** Returns a safe empty content object for use when CMS is unavailable or not configured. */
const emptyMarketingContent = (cmsAvailable = false): AppMarketingContent => ({
    banners: [],
    cmsAvailable,
    promotions: [],
});

/**
 * Resolves the CMS base URL from environment variables.
 * `NEXT_PUBLIC_CMS_URL` is kept as a fallback for cases where the CMS URL
 * is shared with a Next.js frontend in the same deployment environment.
 */
const getCmsBaseUrl = () => process.env.CMS_URL || process.env.NEXT_PUBLIC_CMS_URL || '';

/**
 * Coerces an unknown CMS field value to a trimmed non-empty string, or `null`.
 * CMS data arrives as `unknown` because the content-client types are loose;
 * this guard prevents empty strings from being rendered as placeholder text.
 */
const stringOrNull = (value: unknown): string | null => {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
};

/** Coerces an unknown CMS field value to a finite number, or 0. */
const numberOrZero = (value: unknown): number => (
    typeof value === 'number' && Number.isFinite(value) ? value : 0
);

/**
 * Maps a raw CMS `AppBanner` to a `RenderableBanner` for the client.
 * Returns `null` when required fields (title, message) are absent so the
 * caller can filter without conditional rendering logic.
 * Tone is validated against the known variants; unknown CMS values fall back
 * to `'info'` to avoid a broken badge style.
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
 * Maps a raw CMS `AppPromotion` to a `RenderablePromotion`.
 * Returns `null` when required fields are absent, just like `toBanner`.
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
 * Checks whether a promotion falls within its active window.
 * Promotions without a `startsAt` are considered already started.
 * Promotions without an `endsAt` run indefinitely.
 * Invalid date strings (from bad CMS data) are silently treated as no bound.
 */
const isPromotionActive = (promotion: RenderablePromotion, now = new Date()) => {
    const startsAt = promotion.startsAt ? new Date(promotion.startsAt) : null;
    const endsAt = promotion.endsAt ? new Date(promotion.endsAt) : null;

    if (startsAt && !Number.isNaN(startsAt.getTime()) && startsAt > now) return false;
    if (endsAt && !Number.isNaN(endsAt.getTime()) && endsAt < now) return false;

    return true;
};

/** Sort comparator: higher priority values surface first. */
const byPriorityDesc = <T extends { priority: number }>(left: T, right: T) => right.priority - left.priority;

/**
 * Fetches banners and promotions from the CMS for the given app slug.
 * Strips inactive promotions (outside their date window) and sorts both lists
 * by descending priority so the most important content renders first.
 *
 * Returns an empty content object (not a thrown error) when the CMS is not
 * configured or the request fails — the app must never break because the
 * CMS is down.
 *
 * @param appSlug - The CMS app slug to scope content to (e.g. `'duplicator'`)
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
 * Removes campaign-keyed content that the current store is not eligible to see.
 *
 * Eligibility is determined by the Platform API and passed in as
 * `eligibleCampaignKeys`. Content without a campaign key is always shown.
 * Campaign-keyed content is hidden entirely until `eligibilityKnown` is `true`
 * to avoid a flash of inappropriate content while eligibility is loading.
 *
 * @param content - The full content object from `loadAppMarketingContent`
 * @param eligibleCampaignKeys - Campaign keys this store qualifies for
 * @param eligibilityKnown - Whether eligibility data has finished loading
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
