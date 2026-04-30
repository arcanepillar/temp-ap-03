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
    it('free plan has maxDuplications of 5', () => {
        expect(PLAN_LIMITS.free.maxDuplications).toBe(5);
    });

    it('starter and pro have unlimited duplications', () => {
        expect(PLAN_LIMITS.starter.maxDuplications).toBe(Infinity);
        expect(PLAN_LIMITS.pro.maxDuplications).toBe(Infinity);
    });

    it('only pro has selective widgets and drag-drop', () => {
        expect(PLAN_LIMITS.free.selectiveWidgets).toBe(false);
        expect(PLAN_LIMITS.starter.selectiveWidgets).toBe(false);
        expect(PLAN_LIMITS.pro.selectiveWidgets).toBe(true);
        expect(PLAN_LIMITS.pro.dragDrop).toBe(true);
    });

    it('free plan restricts to 1 channel', () => {
        expect(PLAN_LIMITS.free.maxChannels).toBe(1);
    });

    it('starter and pro allow unlimited channels (null)', () => {
        expect(PLAN_LIMITS.starter.maxChannels).toBeNull();
        expect(PLAN_LIMITS.pro.maxChannels).toBeNull();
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
    });

    it('falls back to free for unknown tiers', () => {
        expect(getPlanFeatures('unknown')).toEqual(PLAN_LIMITS.free);
        expect(getPlanFeatures('')).toEqual(PLAN_LIMITS.free);
    });
});

// ── canPerformAction ──────────────────────────────────────────────────────────

describe('canPerformAction', () => {
    it('free plan cannot perform selective, dragDrop, rearrange, or history', () => {
        expect(canPerformAction('free', 'selective')).toBe(false);
        expect(canPerformAction('free', 'dragDrop')).toBe(false);
        expect(canPerformAction('free', 'rearrange')).toBe(false);
        expect(canPerformAction('free', 'history')).toBe(false);
    });

    it('starter plan can access history but not selective copy or drag-drop', () => {
        expect(canPerformAction('starter', 'history')).toBe(true);
        expect(canPerformAction('starter', 'selective')).toBe(false);
        expect(canPerformAction('starter', 'dragDrop')).toBe(false);
    });

    it('pro plan can perform all actions', () => {
        expect(canPerformAction('pro', 'selective')).toBe(true);
        expect(canPerformAction('pro', 'dragDrop')).toBe(true);
        expect(canPerformAction('pro', 'rearrange')).toBe(true);
        expect(canPerformAction('pro', 'history')).toBe(true);
    });

    it('returns false for unknown actions', () => {
        expect(canPerformAction('pro', 'unknown' as never)).toBe(false);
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
});

// ── mapPlanIdToTier ───────────────────────────────────────────────────────────

describe('mapPlanIdToTier', () => {
    beforeEach(() => {
        vi.stubEnv('BC_PLAN_ID_STARTER', 'starter-plan-123');
        vi.stubEnv('BC_PLAN_ID_PRO', 'pro-plan-456');
    });

    it('maps the starter plan ID to "starter"', () => {
        expect(mapPlanIdToTier('starter-plan-123')).toBe('starter');
    });

    it('maps the pro plan ID to "pro"', () => {
        expect(mapPlanIdToTier('pro-plan-456')).toBe('pro');
    });

    it('falls back to "free" for unknown plan IDs', () => {
        expect(mapPlanIdToTier('unknown-plan')).toBe('free');
        expect(mapPlanIdToTier('')).toBe('free');
    });
});
