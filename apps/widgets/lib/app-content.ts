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

const emptyMarketingContent = (cmsAvailable = false): AppMarketingContent => ({
    banners: [],
    cmsAvailable,
    promotions: [],
});

const getCmsBaseUrl = () => process.env.CMS_URL || process.env.NEXT_PUBLIC_CMS_URL || '';

const stringOrNull = (value: unknown): string | null => {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
};

const numberOrZero = (value: unknown): number => (
    typeof value === 'number' && Number.isFinite(value) ? value : 0
);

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

const isPromotionActive = (promotion: RenderablePromotion, now = new Date()) => {
    const startsAt = promotion.startsAt ? new Date(promotion.startsAt) : null;
    const endsAt = promotion.endsAt ? new Date(promotion.endsAt) : null;

    if (startsAt && !Number.isNaN(startsAt.getTime()) && startsAt > now) return false;
    if (endsAt && !Number.isNaN(endsAt.getTime()) && endsAt < now) return false;

    return true;
};

const byPriorityDesc = <T extends { priority: number }>(left: T, right: T) => right.priority - left.priority;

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
