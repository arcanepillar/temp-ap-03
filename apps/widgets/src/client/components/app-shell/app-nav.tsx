'use client';

import Link, { usePathname } from '@/lib/navigation';
import { Lock, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';
import type { PlanTier } from '@/types';

interface NavItem {
    path: string;
    label: string;
    requiredTier: PlanTier | null; // null = all plans
}

const NAV_ITEMS: NavItem[] = [
    { path: '/widgets',         label: 'Templates',       requiredTier: null },
    { path: '/page-templates',  label: 'Page Templates',  requiredTier: 'pro' },
    { path: '/placements',      label: 'Placements',      requiredTier: null },
    { path: '/billing',         label: 'Billing',         requiredTier: null },
];

const TIER_RANK: Record<PlanTier, number> = { free: 0, starter: 1, pro: 2, plus: 3 };

function meetsRequirement(tier: PlanTier | undefined, required: PlanTier): boolean {
    return (TIER_RANK[tier ?? 'free'] ?? 0) >= TIER_RANK[required];
}

/**
 * Route-based navigation bar replacing the old tab switcher. Locked items redirect
 * to /billing instead of switching to that feature.
 */
export function AppNav() {
    const pathname = usePathname();
    const { plan } = useAppShell();
    const { withContext } = useSession();

    return (
        <div className="flex shrink-0 border-b border-border bg-background">
            {NAV_ITEMS.map((item) => {
                const locked = item.requiredTier !== null && !meetsRequirement(plan?.tier, item.requiredTier);
                const isActive = pathname === item.path;
                const href = locked ? withContext('/billing') : withContext(item.path);

                return (
                    <Link
                        key={item.path}
                        href={href}
                        className={cn(
                            'flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors',
                            isActive && !locked
                                ? 'border-primary text-foreground'
                                : 'border-transparent text-muted-foreground hover:text-foreground',
                            locked && 'opacity-60',
                        )}
                    >
                        {item.label}
                        {locked && <Lock className="size-2.5" />}
                    </Link>
                );
            })}
            {plan?.isAdmin && (
                <Link
                    href="/admin/widget-templates"
                    className={cn(
                        'ml-auto flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors',
                        pathname.startsWith('/admin')
                            ? 'border-primary text-foreground'
                            : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                >
                    <ShieldCheck className="size-3.5" />
                    Admin
                </Link>
            )}
        </div>
    );
}
