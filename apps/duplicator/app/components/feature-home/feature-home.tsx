'use client';

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import {
    Copy,
    Layers,
    GripVertical,
    Files,
    History,
    RotateCcw,
    Download,
    GitCompareArrows,
} from 'lucide-react';
import { AppHeader } from '@/app/components/app-shell/app-header';
import { FeatureCard } from './feature-card';

/**
 * Reads ?billing= on mount and fires a toast so the user knows the outcome of a
 * checkout redirect. Strips the param so refreshes stay clean. This lives here
 * because the billing return route redirects back to /.
 */
function useBillingRedirectToast() {
    const handled = useRef(false);

    useEffect(() => {
        if (handled.current || typeof window === 'undefined') return;
        handled.current = true;

        const url = new URL(window.location.href);
        const billing = url.searchParams.get('billing');

        if (billing === 'success') {
            toast.success('Billing updated.');
        } else if (billing === 'abandoned') {
            toast.error('Billing checkout was not completed.');
        } else if (billing === 'legacy-upgrade') {
            toast.message('Upgrade options are available on the Billing page.');
        } else {
            return; // no billing param — nothing to clean up
        }

        url.searchParams.delete('billing');
        window.history.replaceState(null, '', url.toString());
    }, []);
}

const FEATURES = [
    {
        title: 'Duplicate Page',
        description: 'Copy widget layouts from one page to another within the selected channel.',
        icon: Copy,
        href: '/duplicate',
        requiredTier: 'free' as const,
    },
    {
        title: 'Widget Editor',
        description: 'Selectively stage and arrange individual widgets before publishing.',
        icon: Layers,
        href: '/editor',
        requiredTier: 'pro' as const,
    },
    {
        title: 'Rearrange',
        description: 'Drag and drop widgets within a page to reorder regions without a full copy.',
        icon: GripVertical,
        href: '/rearrange',
        requiredTier: 'pro' as const,
    },
    {
        title: 'Multi-Page Copy',
        description: 'Copy one source layout to multiple destination pages in a single action.',
        icon: Files,
        href: '/multipage',
        requiredTier: 'plus' as const,
    },
    {
        title: 'History',
        description: 'Audit trail of every duplication attempt with status and widget counts.',
        icon: History,
        href: '/history',
        requiredTier: 'starter' as const,
    },
    {
        title: 'Restore',
        description: 'Roll back any page to a snapshot captured before a previous duplication.',
        icon: RotateCcw,
        href: '/restore',
        requiredTier: 'starter' as const,
    },
    {
        title: 'Export / Import',
        description: 'Download a page layout as JSON and re-apply it to any page or store.',
        icon: Download,
        href: '/layouts',
        requiredTier: 'pro' as const,
    },
    {
        title: 'Compare',
        description: 'Compare two pages side-by-side before committing a copy.',
        icon: GitCompareArrows,
        href: '/compare',
        requiredTier: 'pro' as const,
    },
] as const;

/**
 * Landing page showing every feature as a navigable card. Acts as the app's home
 * and top-level navigation — there is no separate nav bar at this level.
 */
export function FeatureHome() {
    useBillingRedirectToast();

    return (
        <div className="flex h-dvh flex-col overflow-hidden bg-background">
            <AppHeader />
            <main className="flex-1 overflow-y-auto p-6">
                <div className="mx-auto max-w-3xl">
                    <p className="mb-6 text-sm text-muted-foreground">
                        Select a feature to get started.
                    </p>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {FEATURES.map((f) => (
                            <FeatureCard
                                key={f.href}
                                title={f.title}
                                description={f.description}
                                icon={f.icon}
                                href={f.href}
                                requiredTier={f.requiredTier}
                                comingSoon={(f as { comingSoon?: boolean }).comingSoon ?? false}
                            />
                        ))}
                    </div>
                </div>
            </main>
        </div>
    );
}
