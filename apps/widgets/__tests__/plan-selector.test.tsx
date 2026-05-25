// @vitest-environment jsdom
/**
 * Regression coverage for shared billing plan selection behavior used by all embedded apps.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PlanSelector } from '@arcane/ui';
import { widgetsBillingCatalog } from '@/lib/billing/catalog';

afterEach(cleanup);

describe('PlanSelector', () => {
    it('does not request a free-plan change when free is already current', () => {
        const onSelectPlan = vi.fn();

        render(
            <PlanSelector
                catalog={widgetsBillingCatalog}
                currentTier="free"
                channels={[
                    { id: 1, name: 'Primary channel' },
                    { id: 2, name: 'Secondary channel' },
                ]}
                activeChannelIds={[1]}
                onSelectPlan={onSelectPlan}
            />,
        );

        fireEvent.click(screen.getByText('Starter'));
        expect(screen.getByText(/Choose channels for Starter/)).toBeTruthy();

        const freeCard = screen.getByRole('button', { name: 'Current plan' }).parentElement;
        expect(freeCard).toBeTruthy();

        fireEvent.click(freeCard!);

        expect(onSelectPlan).not.toHaveBeenCalled();
        expect(screen.queryByText(/Choose channels for Starter/)).toBeNull();
    });
});
