'use client';

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { Code2, Puzzle, CheckCircle2, Circle, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FeatureCard } from './feature-card';
import { useMerchantTemplates } from '@/hooks/use-merchant-templates';
import { useAllPlacements } from '@/hooks/use-placements';
import { useSession } from '@/context/session';
import { useRouter } from '@/lib/navigation';

/**
 * Reads the `?billing=` query param injected by the billing redirect flow and shows a
 * toast matching the outcome. The ref guard prevents the toast from firing twice in React
 * StrictMode's double-invocation. The param is removed from the URL after display so
 * refreshing the page doesn't re-toast.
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
            return;
        }

        url.searchParams.delete('billing');
        window.history.replaceState(null, '', url.toString());
    }, []);
}

// Billing removed — it lives in the header, not the feature grid.
const FEATURES = [
    {
        title: 'My Widgets',
        description: 'Create, edit, and publish custom widgets for Page Builder.',
        icon: Code2,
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
] as const;

interface StepProps {
    done: boolean;
    label: string;
    actionLabel?: string;
    onAction?: () => void;
}

/** Single step row in the Getting Started checklist. */
function Step({ done, label, actionLabel, onAction }: StepProps) {
    return (
        <div className="flex items-center gap-3 rounded-md p-2">
            {done ? (
                <CheckCircle2 className="size-4 shrink-0 text-green-500" />
            ) : (
                <Circle className="size-4 shrink-0 text-muted-foreground" />
            )}
            <span className={`flex-1 text-sm ${done ? 'text-muted-foreground line-through' : ''}`}>
                {label}
            </span>
            {!done && actionLabel && onAction && (
                <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" onClick={onAction}>
                    {actionLabel}
                    <ArrowRight className="size-3" />
                </Button>
            )}
        </div>
    );
}

/**
 * Getting Started checklist shown until the merchant has created their first widget
 * and placement. Hides automatically once all steps are complete.
 */
function GettingStartedChecklist() {
    const { data: templates, isLoading: templatesLoading } = useMerchantTemplates();
    const { data: placements, isLoading: placementsLoading } = useAllPlacements();
    const { withContext } = useSession();
    const router = useRouter();

    const navTo = (path: string) => {
        const nav = withContext(path);
        const qs = nav.query ? '?' + new URLSearchParams(nav.query as Record<string, string>).toString() : '';
        router.push(nav.pathname + qs);
    };

    if (templatesLoading || placementsLoading) return null;

    const hasWidget = (templates?.length ?? 0) > 0;
    const hasPlacement = (placements?.length ?? 0) > 0;
    const allDone = hasWidget && hasPlacement;

    if (allDone) return null;

    return (
        <div className="mb-6 rounded-lg border border-border bg-card p-4">
            <p className="mb-3 text-sm font-medium">Getting Started</p>
            <div className="space-y-1">
                <Step
                    done={hasWidget}
                    label="Create your first custom widget"
                    actionLabel="Create Widget"
                    onAction={() => navTo('/widgets/new')}
                />
                <Step
                    done={hasPlacement}
                    label="Add a placement to put your widget on a page"
                    actionLabel="Add Placement"
                    onAction={() => navTo('/placements/new')}
                />
                <Step
                    done={allDone}
                    label="You're live — your widget is placed and ready"
                />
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
                </div>
            </div>
        </div>
    );
}
