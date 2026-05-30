'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { LayoutTemplate, Puzzle, ShieldCheck, CheckCircle2, Circle, ArrowRight, BookTemplate } from 'lucide-react';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';
import { useRouter } from '@/lib/navigation';
import { useWidgetTemplates } from '@/hooks/use-widget-templates';
import { useAllPlacements } from '@/hooks/use-placements';
import { Button } from '@/components/ui/button';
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

// Billing removed — it lives in the header, not the feature grid.
const FEATURES = [
    {
        title: 'Widget Templates',
        description: 'Browse and enable widget templates for your channels.',
        icon: LayoutTemplate,
        href: '/widgets',
        requiredTier: 'free' as const,
    },
    {
        title: 'Page Templates',
        description: 'Install a curated widget bundle onto a new or existing page in one click.',
        icon: BookTemplate,
        href: '/page-templates',
        requiredTier: 'pro' as const,
    },
    {
        title: 'Placements',
        description: 'Manage where widget templates are placed across your pages.',
        icon: Puzzle,
        href: '/placements',
        requiredTier: 'free' as const,
    },
] as const;

/**
 * Three-step onboarding checklist shown on the home screen until the merchant
 * has both enabled a template and created a placement. Once complete it collapses
 * so it doesn't clutter the home screen on repeat visits.
 */
function GettingStartedChecklist() {
    const { withContext } = useSession();
    const router = useRouter();

    const { data: templates, isLoading: templatesLoading } = useWidgetTemplates();
    const { data: placements, isLoading: placementsLoading } = useAllPlacements();

    const hasEnabledTemplate = Array.isArray(templates) && templates.some((t) => t.enabled);
    const hasPlacement = Array.isArray(placements) && placements.length > 0;
    const allDone = hasEnabledTemplate && hasPlacement;

    // Once all steps complete, show the finished state briefly then collapse.
    const [collapsed, setCollapsed] = useState(false);
    useEffect(() => {
        if (!allDone) return;
        const t = setTimeout(() => setCollapsed(true), 2500);
        return () => clearTimeout(t);
    }, [allDone]);

    if (templatesLoading || placementsLoading || collapsed) return null;

    const navTo = (path: string) => {
        const nav = withContext(path);
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    const steps = [
        {
            label: 'Enable a widget template',
            done: hasEnabledTemplate,
            action: { label: 'Browse templates', path: '/widgets' },
        },
        {
            label: 'Add a placement to a page',
            done: hasPlacement,
            action: hasEnabledTemplate ? { label: 'Add placement', path: '/placements/new' } : null,
        },
        {
            label: "You're live — widgets are on your storefront",
            done: allDone,
            action: null,
        },
    ];

    return (
        <div className="mb-6 rounded-xl border border-border bg-muted/30 p-5">
            <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Getting started
            </p>
            <div className="flex flex-col gap-3">
                {steps.map((step) => (
                    <div key={step.label} className="flex items-center gap-3">
                        {step.done
                            ? <CheckCircle2 className="size-4 shrink-0 text-green-500" />
                            : <Circle className="size-4 shrink-0 text-muted-foreground/50" />}
                        <span className={step.done ? 'text-sm line-through text-muted-foreground' : 'text-sm'}>
                            {step.label}
                        </span>
                        {!step.done && step.action && (
                            <Button
                                size="sm"
                                variant="ghost"
                                className="ml-auto h-7 gap-1 px-2 text-xs"
                                onClick={() => navTo(step.action!.path)}
                            >
                                {step.action.label}
                                <ArrowRight className="size-3" />
                            </Button>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}

/**
 * Home page content. Outer shell (header, billing banner, nav) is provided by
 * FeaturesLayout — FeatureHome only renders its inner scrollable content area.
 */
export function FeatureHome() {
    useBillingRedirectToast();
    const { plan } = useAppShell();

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-3xl">
                <div className="mb-6">
                    <h1 className="text-base font-semibold">Home</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Select a feature to get started.</p>
                </div>
                <GettingStartedChecklist />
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
        </div>
    );
}
