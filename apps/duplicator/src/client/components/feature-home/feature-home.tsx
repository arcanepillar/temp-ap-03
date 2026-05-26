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
    CheckCircle2,
    Circle,
    ArrowRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FeatureCard } from './feature-card';
import { useDuplicationHistory } from '@/hooks/use-duplication-history';
import { useSession } from '@/context/session';
import { useRouter } from '@/lib/navigation';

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
            return;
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
 * Getting Started checklist shown until the merchant has completed their first
 * duplication. Disappears automatically once all steps are done.
 */
function GettingStartedChecklist() {
    const { data: historyData, isLoading } = useDuplicationHistory(true);
    const { withContext } = useSession();
    const router = useRouter();

    const navTo = (path: string) => {
        const nav = withContext(path);
        const qs = nav.query ? '?' + new URLSearchParams(nav.query as Record<string, string>).toString() : '';
        router.push(nav.pathname + qs);
    };

    if (isLoading) return null;

    const hasDuplicated = (historyData?.data?.length ?? 0) > 0;
    if (hasDuplicated) return null;

    return (
        <div className="mb-6 rounded-lg border border-border bg-card p-4">
            <p className="mb-3 text-sm font-medium">Getting Started</p>
            <div className="space-y-1">
                <Step
                    done={false}
                    label="Duplicate your first page layout"
                    actionLabel="Duplicate"
                    onAction={() => navTo('/duplicate')}
                />
                <Step
                    done={false}
                    label="Explore History to review past duplications"
                    actionLabel="History"
                    onAction={() => navTo('/history')}
                />
                <Step
                    done={false}
                    label="Save a snapshot with Restore for safe roll-backs"
                    actionLabel="Restore"
                    onAction={() => navTo('/restore')}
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
        </div>
    );
}
