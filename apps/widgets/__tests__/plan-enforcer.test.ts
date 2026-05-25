import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    getPlanFeatures,
    canPerformAction,
    getChannelAddonPrice,
    mapPlanIdToTier,
    PLAN_LIMITS,
    PLAN_BASE_PRICES,
    CHANNEL_ADDON_RATE,
} from '../lib/services/plan-enforcer';

// ── Constants ─────────────────────────────────────────────────────────────────

describe('PLAN_LIMITS', () => {
    it('free plan restricts to 1 channel', () => {
        expect(PLAN_LIMITS.free.maxChannels).toBe(1);
    });

    it('starter, pro, plus allow unlimited channels', () => {
        expect(PLAN_LIMITS.starter.maxChannels).toBeNull();
        expect(PLAN_LIMITS.pro.maxChannels).toBeNull();
        expect(PLAN_LIMITS.plus.maxChannels).toBeNull();
    });

    it('pro and plus have premium templates and page templates; free and starter do not', () => {
        expect(PLAN_LIMITS.free.premiumTemplates).toBe(false);
        expect(PLAN_LIMITS.starter.premiumTemplates).toBe(false);
        expect(PLAN_LIMITS.pro.premiumTemplates).toBe(true);
        expect(PLAN_LIMITS.plus.premiumTemplates).toBe(true);

        expect(PLAN_LIMITS.free.pageTemplates).toBe(false);
        expect(PLAN_LIMITS.starter.pageTemplates).toBe(false);
        expect(PLAN_LIMITS.pro.pageTemplates).toBe(true);
        expect(PLAN_LIMITS.plus.pageTemplates).toBe(true);
    });

    it('maxEnabledTemplates reflects per-tier caps', () => {
        expect(PLAN_LIMITS.free.maxEnabledTemplates).toBe(2);
        expect(PLAN_LIMITS.starter.maxEnabledTemplates).toBe(10);
        expect(PLAN_LIMITS.pro.maxEnabledTemplates).toBe(30);
        expect(PLAN_LIMITS.plus.maxEnabledTemplates).toBeNull();
    });

    it('starter and above have placement history', () => {
        expect(PLAN_LIMITS.free.placementHistory).toBe(false);
        expect(PLAN_LIMITS.starter.placementHistory).toBe(true);
        expect(PLAN_LIMITS.pro.placementHistory).toBe(true);
        expect(PLAN_LIMITS.plus.placementHistory).toBe(true);
    });
});

describe('CHANNEL_ADDON_RATE', () => {
    it('is 0.5 (50% of base price)', () => {
        expect(CHANNEL_ADDON_RATE).toBe(0.5);
    });
});

// ── getPlanFeatures ───────────────────────────────────────────────────────────

describe('getPlanFeatures', () => {
    it('returns correct features for each tier', () => {
        expect(getPlanFeatures('free')).toEqual(PLAN_LIMITS.free);
        expect(getPlanFeatures('starter')).toEqual(PLAN_LIMITS.starter);
        expect(getPlanFeatures('pro')).toEqual(PLAN_LIMITS.pro);
        expect(getPlanFeatures('plus')).toEqual(PLAN_LIMITS.plus);
    });

    it('falls back to free for unknown tiers', () => {
        expect(getPlanFeatures('unknown')).toEqual(PLAN_LIMITS.free);
        expect(getPlanFeatures('')).toEqual(PLAN_LIMITS.free);
    });
});

// ── canPerformAction ──────────────────────────────────────────────────────────

describe('canPerformAction', () => {
    it('free plan cannot perform any gated actions', () => {
        expect(canPerformAction('free', 'premiumTemplates')).toBe(false);
        expect(canPerformAction('free', 'pageTemplates')).toBe(false);
        expect(canPerformAction('free', 'placementHistory')).toBe(false);
    });

    it('starter plan can access placement history but not premium/page templates', () => {
        expect(canPerformAction('starter', 'placementHistory')).toBe(true);
        expect(canPerformAction('starter', 'premiumTemplates')).toBe(false);
        expect(canPerformAction('starter', 'pageTemplates')).toBe(false);
    });

    it('pro plan can access all actions', () => {
        expect(canPerformAction('pro', 'placementHistory')).toBe(true);
        expect(canPerformAction('pro', 'premiumTemplates')).toBe(true);
        expect(canPerformAction('pro', 'pageTemplates')).toBe(true);
    });

    it('plus plan can perform all actions', () => {
        expect(canPerformAction('plus', 'premiumTemplates')).toBe(true);
        expect(canPerformAction('plus', 'pageTemplates')).toBe(true);
        expect(canPerformAction('plus', 'placementHistory')).toBe(true);
    });

    it('returns false for unknown actions', () => {
        expect(canPerformAction('plus', 'unknown' as never)).toBe(false);
    });
});

// ── getChannelAddonPrice ──────────────────────────────────────────────────────

describe('getChannelAddonPrice', () => {
    it('returns 0 for free plan', () => {
        expect(getChannelAddonPrice('free')).toBe(0);
    });

    it('returns 50% of base price for starter', () => {
        expect(getChannelAddonPrice('starter')).toBe(PLAN_BASE_PRICES.starter * 0.5);
        expect(getChannelAddonPrice('starter')).toBe(9.5);
    });

    it('returns 50% of base price for pro', () => {
        expect(getChannelAddonPrice('pro')).toBe(PLAN_BASE_PRICES.pro * 0.5);
        expect(getChannelAddonPrice('pro')).toBe(24.5);
    });

    it('returns 50% of base price for plus', () => {
        expect(getChannelAddonPrice('plus')).toBe(PLAN_BASE_PRICES.plus * 0.5);
        expect(getChannelAddonPrice('plus')).toBe(39.5);
    });
});

// ── mapPlanIdToTier ───────────────────────────────────────────────────────────

describe('mapPlanIdToTier', () => {
    beforeEach(() => {
        vi.stubEnv('BC_PLAN_ID_STARTER', 'starter-plan-123');
        vi.stubEnv('BC_PLAN_ID_PRO', 'pro-plan-456');
        vi.stubEnv('BC_PLAN_ID_PLUS', 'plus-plan-789');
    });

    it('maps the starter plan ID to "starter"', () => {
        expect(mapPlanIdToTier('starter-plan-123')).toBe('starter');
    });

    it('maps the pro plan ID to "pro"', () => {
        expect(mapPlanIdToTier('pro-plan-456')).toBe('pro');
    });

    it('maps the plus plan ID to "plus"', () => {
        expect(mapPlanIdToTier('plus-plan-789')).toBe('plus');
    });

    it('falls back to "free" for unknown plan IDs', () => {
        expect(mapPlanIdToTier('unknown-plan')).toBe('free');
        expect(mapPlanIdToTier('')).toBe('free');
    });
});
