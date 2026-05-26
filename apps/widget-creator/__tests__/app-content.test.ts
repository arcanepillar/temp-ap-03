import { describe, expect, it } from 'vitest';
import { filterAppMarketingContent, type AppMarketingContent } from '../lib/app-content';

const content: AppMarketingContent = {
    banners: [
        {
            campaignKey: null,
            ctaLabel: null,
            href: null,
            id: 'public-banner',
            message: 'Public banner',
            placement: 'billing',
            priority: 1,
            title: 'Public',
            tone: 'info',
        },
        {
            campaignKey: 'cross_sell:duplicator',
            ctaLabel: null,
            href: null,
            id: 'targeted-banner',
            message: 'Targeted banner',
            placement: 'billing',
            priority: 2,
            title: 'Targeted',
            tone: 'info',
        },
    ],
    cmsAvailable: true,
    promotions: [],
};

describe('app-content campaign filtering', () => {
    it('keeps public CMS content when Platform eligibility is unknown', () => {
        const filtered = filterAppMarketingContent(content, {
            eligibleCampaignKeys: [],
            eligibilityKnown: false,
        });

        expect(filtered.banners.map((banner) => banner.id)).toEqual(['public-banner']);
        expect(filtered.cmsAvailable).toBe(true);
    });

    it('keeps campaign-keyed content only for matching Platform eligibility', () => {
        const filtered = filterAppMarketingContent(content, {
            eligibleCampaignKeys: ['cross_sell:duplicator'],
            eligibilityKnown: true,
        });

        expect(filtered.banners.map((banner) => banner.id)).toEqual([
            'public-banner',
            'targeted-banner',
        ]);
    });
});
