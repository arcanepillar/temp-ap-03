// @vitest-environment jsdom
/**
 * Focused rendering tests for stateless and lightly-stateful UI components.
 * Hook dependencies are mocked at the module boundary; actual SWR/fetch is never invoked.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';

// Radix Dialog renders into body portals; explicit cleanup prevents DOM bleed between tests.
afterEach(cleanup);

// ── Module mocks ─────────────────────────────────────────────────────────────

// next/navigation is imported by several components transitively; stub the minimal surface.
vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
    useSearchParams: () => new URLSearchParams(),
    usePathname: () => '/',
}));

// ── MergeDialog ───────────────────────────────────────────────────────────────

import { MergeDialog } from '../app/components/page-duplicator/merge-dialog';

describe('MergeDialog', () => {
    it('renders nothing when isOpen is false', () => {
        render(<MergeDialog isOpen={false} onSelect={vi.fn()} onClose={vi.fn()} />);
        // Radix Dialog portals are not in the container when closed.
        expect(screen.queryByText('Copy to existing page')).toBeNull();
    });

    it('shows the dialog title when open', () => {
        render(<MergeDialog isOpen onSelect={vi.fn()} onClose={vi.fn()} />);
        expect(screen.getByText('Copy to existing page')).toBeTruthy();
    });

    it('calls onSelect("overwrite") when the Overwrite button is clicked', () => {
        const onSelect = vi.fn();
        render(<MergeDialog isOpen onSelect={onSelect} onClose={vi.fn()} />);
        fireEvent.click(screen.getByText('Overwrite'));
        expect(onSelect).toHaveBeenCalledWith('overwrite');
    });

    it('calls onSelect("merge") when the Merge button is clicked', () => {
        const onSelect = vi.fn();
        render(<MergeDialog isOpen onSelect={onSelect} onClose={vi.fn()} />);
        fireEvent.click(screen.getByText('Merge'));
        expect(onSelect).toHaveBeenCalledWith('merge');
    });

    it('disables both action buttons when isLoading is true', () => {
        render(<MergeDialog isOpen onSelect={vi.fn()} onClose={vi.fn()} isLoading />);
        // Query the two action buttons by their label text; the Radix close icon button is excluded.
        const overwrite = screen.getByText('Overwrite').closest('button') as HTMLButtonElement;
        const merge = screen.getByText('Merge').closest('button') as HTMLButtonElement;
        expect(overwrite.disabled).toBe(true);
        expect(merge.disabled).toBe(true);
    });

    it('action buttons are enabled when isLoading is false', () => {
        render(<MergeDialog isOpen onSelect={vi.fn()} onClose={vi.fn()} isLoading={false} />);
        const overwrite = screen.getByText('Overwrite').closest('button') as HTMLButtonElement;
        const merge = screen.getByText('Merge').closest('button') as HTMLButtonElement;
        expect(overwrite.disabled).toBe(false);
        expect(merge.disabled).toBe(false);
    });
});

// ── NewPageForm ───────────────────────────────────────────────────────────────

import { NewPageForm } from '../app/components/page-duplicator/new-page-form';

describe('NewPageForm', () => {
    const defaultValue = { name: '', url: '', is_visible: true };

    it('renders name and URL inputs', () => {
        render(<NewPageForm value={defaultValue} onChange={vi.fn()} />);
        expect(screen.getByPlaceholderText('My new page')).toBeTruthy();
        expect(screen.getByPlaceholderText('/my-new-page/')).toBeTruthy();
    });

    it('calls onChange with updated name when the name input changes', () => {
        const onChange = vi.fn();
        render(<NewPageForm value={defaultValue} onChange={onChange} />);
        fireEvent.change(screen.getByPlaceholderText('My new page'), {
            target: { value: 'About Us' },
        });
        expect(onChange).toHaveBeenCalledWith({ ...defaultValue, name: 'About Us' });
    });

    it('calls onChange with updated url when the URL input changes', () => {
        const onChange = vi.fn();
        render(<NewPageForm value={defaultValue} onChange={onChange} />);
        fireEvent.change(screen.getByPlaceholderText('/my-new-page/'), {
            target: { value: '/about/' },
        });
        expect(onChange).toHaveBeenCalledWith({ ...defaultValue, url: '/about/' });
    });

    it('reflects the current is_visible state in the checkbox', () => {
        // Radix Checkbox renders a custom element: use aria-checked, not .checked.
        const { rerender } = render(
            <NewPageForm value={{ ...defaultValue, is_visible: true }} onChange={vi.fn()} />,
        );
        expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe('true');

        rerender(<NewPageForm value={{ ...defaultValue, is_visible: false }} onChange={vi.fn()} />);
        expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe('false');
    });

    it('disables inputs when disabled prop is set', () => {
        render(<NewPageForm value={defaultValue} onChange={vi.fn()} disabled />);
        expect((screen.getByPlaceholderText('My new page') as HTMLInputElement).disabled).toBe(true);
        expect((screen.getByPlaceholderText('/my-new-page/') as HTMLInputElement).disabled).toBe(true);
    });
});

// ── PlanBadge ─────────────────────────────────────────────────────────────────

vi.mock('../hooks/use-plan', () => ({
    usePlan: vi.fn(),
}));

import { usePlan } from '../hooks/use-plan';
import { PlanBadge } from '../app/components/page-duplicator/plan-badge';

describe('PlanBadge', () => {
    it('renders a loading skeleton when plan data is absent', () => {
        vi.mocked(usePlan).mockReturnValue({ data: undefined, isLoading: true } as ReturnType<typeof usePlan>);
        const { container } = render(<PlanBadge />);
        // Skeleton is a plain div with animate-pulse — no visible text.
        expect(screen.queryByRole('status')).toBeNull();
        expect(container.querySelector('.animate-pulse')).toBeTruthy();
    });

    it('shows the tier badge for a free plan', () => {
        vi.mocked(usePlan).mockReturnValue({
            data: { tier: 'free', remaining: 3 } as ReturnType<typeof usePlan>['data'],
            isLoading: false,
        } as ReturnType<typeof usePlan>);
        render(<PlanBadge />);
        expect(screen.getByText('Free')).toBeTruthy();
    });

    it('shows remaining duplication count for free plan', () => {
        vi.mocked(usePlan).mockReturnValue({
            data: { tier: 'free', remaining: 2 } as ReturnType<typeof usePlan>['data'],
            isLoading: false,
        } as ReturnType<typeof usePlan>);
        render(<PlanBadge />);
        expect(screen.getByText(/2 \/ 5 duplications remaining/)).toBeTruthy();
    });

    it('does not show remaining count for a paid plan', () => {
        vi.mocked(usePlan).mockReturnValue({
            data: { tier: 'pro', remaining: Infinity } as ReturnType<typeof usePlan>['data'],
            isLoading: false,
        } as ReturnType<typeof usePlan>);
        render(<PlanBadge />);
        expect(screen.getByText('Pro')).toBeTruthy();
        expect(screen.queryByText(/duplications remaining/)).toBeNull();
    });
});

// ── PlanGate ──────────────────────────────────────────────────────────────────

// usePlan is already mocked above — reuse the same mock.

import { PlanGate } from '../app/components/page-duplicator/plan-gate';

// UpgradePrompt depends on several billing hooks; stub the whole module so PlanGate
// tests focus purely on the gating logic rather than billing UI wiring.
vi.mock('../app/components/page-duplicator/upgrade-prompt', () => ({
    UpgradePrompt: ({ requiredTier }: { requiredTier: string }) => (
        <div data-testid="upgrade-prompt">{requiredTier}</div>
    ),
}));

describe('PlanGate', () => {
    it('renders children when the plan meets the required tier', () => {
        vi.mocked(usePlan).mockReturnValue({
            data: { tier: 'pro' } as ReturnType<typeof usePlan>['data'],
            isLoading: false,
        } as ReturnType<typeof usePlan>);
        render(
            <PlanGate requiredTier="starter">
                <span>protected content</span>
            </PlanGate>,
        );
        expect(screen.getByText('protected content')).toBeTruthy();
        expect(screen.queryByTestId('upgrade-prompt')).toBeNull();
    });

    it('renders the UpgradePrompt when the plan is below the required tier', () => {
        vi.mocked(usePlan).mockReturnValue({
            data: { tier: 'free' } as ReturnType<typeof usePlan>['data'],
            isLoading: false,
        } as ReturnType<typeof usePlan>);
        render(
            <PlanGate requiredTier="pro">
                <span>protected content</span>
            </PlanGate>,
        );
        expect(screen.queryByText('protected content')).toBeNull();
        expect(screen.getByTestId('upgrade-prompt')).toBeTruthy();
    });

    it('renders the custom fallback instead of UpgradePrompt when provided', () => {
        vi.mocked(usePlan).mockReturnValue({
            data: { tier: 'free' } as ReturnType<typeof usePlan>['data'],
            isLoading: false,
        } as ReturnType<typeof usePlan>);
        render(
            <PlanGate requiredTier="pro" fallback={<span>custom fallback</span>}>
                <span>protected content</span>
            </PlanGate>,
        );
        expect(screen.getByText('custom fallback')).toBeTruthy();
        expect(screen.queryByTestId('upgrade-prompt')).toBeNull();
    });

    it('renders nothing when plan data has not loaded', () => {
        vi.mocked(usePlan).mockReturnValue({
            data: undefined,
            isLoading: true,
        } as ReturnType<typeof usePlan>);
        const { container } = render(
            <PlanGate requiredTier="starter">
                <span>protected content</span>
            </PlanGate>,
        );
        expect(container.firstChild).toBeNull();
    });

    it('allows access when the plan exactly matches the required tier', () => {
        vi.mocked(usePlan).mockReturnValue({
            data: { tier: 'starter' } as ReturnType<typeof usePlan>['data'],
            isLoading: false,
        } as ReturnType<typeof usePlan>);
        render(
            <PlanGate requiredTier="starter">
                <span>exactly tier content</span>
            </PlanGate>,
        );
        expect(screen.getByText('exactly tier content')).toBeTruthy();
    });
});
