import { describe, expect, it } from 'vitest';
import { classifyBillingChange } from '@/lib/services/billing/billing-logic';

describe('classifyBillingChange', () => {
    const freePlan = {
        activatedChannelIds: [],
        channelCount: 1,
        subscriptionId: null,
        tier: 'free',
    };

    it('treats the first paid purchase as an initial purchase', () => {
        expect(classifyBillingChange(freePlan, 'starter', [1])).toBe('initial_purchase');
    });

    it('classifies tier raises as upgrades', () => {
        expect(classifyBillingChange({
            ...freePlan,
            activatedChannelIds: [1],
            subscriptionId: 'sub-1',
            tier: 'starter',
        }, 'pro', [1])).toBe('upgrade');
    });

    it('classifies added channels without a tier change', () => {
        expect(classifyBillingChange({
            ...freePlan,
            activatedChannelIds: [1],
            channelCount: 1,
            subscriptionId: 'sub-1',
            tier: 'pro',
        }, 'pro', [1, 3004])).toBe('add_channels');
    });

    it('classifies lower tiers and fewer channels as scheduled changes', () => {
        expect(classifyBillingChange({
            ...freePlan,
            activatedChannelIds: [1, 3004],
            channelCount: 2,
            subscriptionId: 'sub-1',
            tier: 'plus',
        }, 'pro', [1, 3004])).toBe('downgrade');

        expect(classifyBillingChange({
            ...freePlan,
            activatedChannelIds: [1, 3004, 3005],
            channelCount: 3,
            subscriptionId: 'sub-1',
            tier: 'pro',
        }, 'pro', [1, 3004])).toBe('remove_channels');
    });

    it('returns null when the billable tier and channel count are unchanged', () => {
        expect(classifyBillingChange({
            ...freePlan,
            activatedChannelIds: [1, 3004],
            channelCount: 2,
            subscriptionId: 'sub-1',
            tier: 'pro',
        }, 'pro', [3004, 1])).toBeNull();
    });
});
