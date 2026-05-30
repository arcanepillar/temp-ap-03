import { describe, it, expect } from 'vitest';
import {
    canManagePages,
    canUploadMedia,
    getRevisionRetentionLimit,
    getPlanFeatures,
} from '../services/plan-enforcer';

describe('getPlanFeatures', () => {
    it('returns free tier features for unknown tier (fails closed)', () => {
        const features = getPlanFeatures('enterprise_unknown');
        // Unknown tier falls back to free — the most restrictive set
        expect(features.maxPages).toBe(1);
        expect(features.mediaUploads).toBe(false);
        expect(features.maxRevisions).toBe(0);
    });

    it('returns correct features for each known tier', () => {
        expect(getPlanFeatures('free').maxPages).toBe(1);
        expect(getPlanFeatures('starter').maxPages).toBe(5);
        expect(getPlanFeatures('growth').maxPages).toBe(25);
        expect(getPlanFeatures('pro').maxPages).toBeNull();
        expect(getPlanFeatures('agency').maxPages).toBeNull();
    });
});

describe('canManagePages', () => {
    describe('free tier (limit: 1 page)', () => {
        it('allows the first page (0 existing)', () => {
            expect(canManagePages('free', 0)).toBe(true);
        });

        it('blocks when limit is reached (1 existing)', () => {
            expect(canManagePages('free', 1)).toBe(false);
        });

        it('blocks when over limit', () => {
            expect(canManagePages('free', 5)).toBe(false);
        });
    });

    describe('starter tier (limit: 5 pages)', () => {
        it('allows up to 4 existing pages', () => {
            expect(canManagePages('starter', 0)).toBe(true);
            expect(canManagePages('starter', 4)).toBe(true);
        });

        it('blocks at exactly 5 existing pages', () => {
            expect(canManagePages('starter', 5)).toBe(false);
        });
    });

    describe('growth tier (limit: 25 pages)', () => {
        it('allows up to 24 existing pages', () => {
            expect(canManagePages('growth', 24)).toBe(true);
        });

        it('blocks at exactly 25 existing pages', () => {
            expect(canManagePages('growth', 25)).toBe(false);
        });
    });

    describe('pro tier (unlimited)', () => {
        it('always allows regardless of page count', () => {
            expect(canManagePages('pro', 0)).toBe(true);
            expect(canManagePages('pro', 1000)).toBe(true);
            expect(canManagePages('pro', 999999)).toBe(true);
        });
    });

    describe('agency tier (unlimited)', () => {
        it('always allows regardless of page count', () => {
            expect(canManagePages('agency', 0)).toBe(true);
            expect(canManagePages('agency', 1000)).toBe(true);
        });
    });

    describe('unknown tier (falls back to free)', () => {
        it('blocks at 1 existing page', () => {
            expect(canManagePages('unknown_tier', 1)).toBe(false);
        });

        it('allows 0 existing pages', () => {
            expect(canManagePages('unknown_tier', 0)).toBe(true);
        });
    });
});

describe('canUploadMedia', () => {
    it('returns false for free tier', () => {
        expect(canUploadMedia('free')).toBe(false);
    });

    it('returns true for starter tier', () => {
        expect(canUploadMedia('starter')).toBe(true);
    });

    it('returns true for growth tier', () => {
        expect(canUploadMedia('growth')).toBe(true);
    });

    it('returns true for pro tier', () => {
        expect(canUploadMedia('pro')).toBe(true);
    });

    it('returns true for agency tier', () => {
        expect(canUploadMedia('agency')).toBe(true);
    });

    it('returns false for unknown tier (fails closed)', () => {
        expect(canUploadMedia('unknown')).toBe(false);
    });
});

describe('getRevisionRetentionLimit', () => {
    it('returns 0 for free tier (no revision history)', () => {
        expect(getRevisionRetentionLimit('free')).toBe(0);
    });

    it('returns 5 for starter tier', () => {
        expect(getRevisionRetentionLimit('starter')).toBe(5);
    });

    it('returns 10 for growth tier', () => {
        expect(getRevisionRetentionLimit('growth')).toBe(10);
    });

    it('returns 20 for pro tier', () => {
        expect(getRevisionRetentionLimit('pro')).toBe(20);
    });

    it('returns 20 for agency tier', () => {
        expect(getRevisionRetentionLimit('agency')).toBe(20);
    });

    it('returns 0 for unknown tier (fails closed — no history for unknown plans)', () => {
        expect(getRevisionRetentionLimit('unknown')).toBe(0);
    });
});

describe('plan tier ordering', () => {
    // Verifies that entitlements escalate monotonically as tiers increase.
    // Regression guard: if a tier's features are accidentally downgraded, this catches it.

    const tiers = ['free', 'starter', 'growth', 'pro', 'agency'] as const;

    it('maxPages is non-decreasing across tiers (null = unlimited, treated as ∞)', () => {
        const limits = tiers.map((t) => getPlanFeatures(t).maxPages ?? Infinity);
        for (let i = 1; i < limits.length; i++) {
            expect(limits[i]).toBeGreaterThanOrEqual(limits[i - 1]);
        }
    });

    it('maxRevisions is non-decreasing across tiers', () => {
        const revisions = tiers.map((t) => getPlanFeatures(t).maxRevisions);
        for (let i = 1; i < revisions.length; i++) {
            expect(revisions[i]).toBeGreaterThanOrEqual(revisions[i - 1]);
        }
    });

    it('mediaQuotaBytes is non-decreasing across tiers', () => {
        const quotas = tiers.map((t) => getPlanFeatures(t).mediaQuotaBytes);
        for (let i = 1; i < quotas.length; i++) {
            expect(quotas[i]).toBeGreaterThanOrEqual(quotas[i - 1]);
        }
    });

    it('bcProductBlocks is unlocked at growth and stays unlocked', () => {
        expect(getPlanFeatures('free').bcProductBlocks).toBe(false);
        expect(getPlanFeatures('starter').bcProductBlocks).toBe(false);
        expect(getPlanFeatures('growth').bcProductBlocks).toBe(true);
        expect(getPlanFeatures('pro').bcProductBlocks).toBe(true);
        expect(getPlanFeatures('agency').bcProductBlocks).toBe(true);
    });

    it('customHtml is only available on pro and agency', () => {
        expect(getPlanFeatures('free').customHtml).toBe(false);
        expect(getPlanFeatures('starter').customHtml).toBe(false);
        expect(getPlanFeatures('growth').customHtml).toBe(false);
        expect(getPlanFeatures('pro').customHtml).toBe(true);
        expect(getPlanFeatures('agency').customHtml).toBe(true);
    });

    it('removeBadge is not available on free or starter', () => {
        expect(getPlanFeatures('free').removeBadge).toBe(false);
        expect(getPlanFeatures('starter').removeBadge).toBe(false);
        expect(getPlanFeatures('growth').removeBadge).toBe(true);
    });
});
