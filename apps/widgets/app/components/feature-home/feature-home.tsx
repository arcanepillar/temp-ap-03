'use client';

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { LayoutTemplate, Puzzle, CreditCard, ShieldCheck } from 'lucide-react';
import { AppHeader } from '@/app/components/app-shell/app-header';
import { useAppShell } from '@/context/app-shell';
import { FeatureCard } from './feature-card';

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
            return;
        }

        url.searchParams.delete('billing');
        window.history.replaceState(null, '', url.toString());
    }, []);
}

const FEATURES = [
    {
        title: 'Widget Templates',
        description: 'Browse and enable widget templates for your channels.',
        icon: LayoutTemplate,
        href: '/widgets',
        requiredTier: 'free' as const,
    },
    {
        title: 'Placements',
        description: 'Manage where widget templates are placed across your pages.',
        icon: Puzzle,
        href: '/placements',
        requiredTier: 'free' as const,
    },
    {
        title: 'Billing',
        description: 'Manage your plan and channel add-ons.',
        icon: CreditCard,
        href: '/billing',
        requiredTier: 'free' as const,
    },
] as const;

export function FeatureHome() {
    useBillingRedirectToast();
    const { plan } = useAppShell();

    return (
        <div className="flex h-dvh flex-col overflow-hidden bg-background">
            <AppHeader />
            <main className="flex-1 overflow-y-auto p-6">
                <div className="mx-auto max-w-3xl">
                    <p className="mb-6 text-sm text-muted-foreground">
                        Select a feature to get started.
                    </p>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {FEATURES.map((f) => (
                            <FeatureCard
                                key={f.href}
                                title={f.title}
                                description={f.description}
                                icon={f.icon}
                                href={f.href}
                                requiredTier={f.requiredTier}
                                comingSoon={false}
                            />
                        ))}
                        {plan?.isAdmin && (
                            <FeatureCard
                                title="Admin"
                                description="Manage widget templates and configs for all merchants."
                                icon={ShieldCheck}
                                href="/admin/widget-templates"
                                requiredTier="free"
                                comingSoon={false}
                            />
                        )}
                    </div>
                </div>
            </main>
        </div>
    );
}
