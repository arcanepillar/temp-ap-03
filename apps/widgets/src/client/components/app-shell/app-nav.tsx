'use client';

import Link, { usePathname } from '@/lib/navigation';
import { Lock, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';
import type { PlanTier } from '@/types';
import { TIER_LABELS, meetsRequirement } from '@/lib/plan-tier';

interface NavItem {
    path: string;
    label: string;
    requiredTier: PlanTier | null; // null = all plans
}

const NAV_ITEMS: NavItem[] = [
    { path: '/',              label: 'Home',          requiredTier: null },
    { path: '/widgets',       label: 'Templates',     requiredTier: null },
    { path: '/page-templates', label: 'Page Templates', requiredTier: 'pro' },
    { path: '/placements',    label: 'Placements',    requiredTier: null },
];

/**
 * Route-based navigation bar. Locked items redirect to /billing. Home nav item
 * ensures the / route gets an active highlight. Lock state uses a tier badge at
 * full opacity rather than opacity-60 so it looks upgradeable, not broken.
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
                        )}
                    >
                        {item.label}
                        {locked && (
                            <Badge variant="outline" className="gap-0.5 px-1 py-0 text-[10px] font-normal">
                                <Lock className="size-2" />
                                {TIER_LABELS[item.requiredTier!]}
                            </Badge>
                        )}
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
