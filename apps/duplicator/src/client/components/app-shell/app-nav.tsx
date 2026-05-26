'use client';

import Link, { usePathname } from '@/lib/navigation';
import { Lock } from 'lucide-react';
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

/** Core routes always visible in the primary row. */
const PRIMARY_NAV: NavItem[] = [
    { path: '/',          label: 'Home',      requiredTier: null },
    { path: '/duplicate', label: 'Duplicate', requiredTier: null },
    { path: '/history',   label: 'History',   requiredTier: 'starter' },
    { path: '/restore',   label: 'Restore',   requiredTier: 'starter' },
];

/** Advanced routes in a visually subordinate second row to prevent overflow on small viewports. */
const ADVANCED_NAV: NavItem[] = [
    { path: '/editor',    label: 'Widget Editor', requiredTier: 'pro' },
    { path: '/rearrange', label: 'Rearrange',     requiredTier: 'pro' },
    { path: '/multipage', label: 'Multi-Page',    requiredTier: 'plus' },
    { path: '/compare',   label: 'Compare',       requiredTier: 'pro' },
    { path: '/layouts',   label: 'Layouts',       requiredTier: 'pro' },
];

function NavLink({ item, pathname, plan, withContext, compact }: {
    item: NavItem;
    pathname: string;
    plan: { tier?: PlanTier } | null | undefined;
    withContext: (path: string) => Parameters<typeof Link>[0]['href'];
    compact?: boolean;
}) {
    const locked = item.requiredTier !== null && !meetsRequirement(plan?.tier, item.requiredTier);
    const isActive = pathname === item.path;
    const href = locked ? withContext('/billing') : withContext(item.path);

    return (
        <Link
            href={href}
            className={cn(
                'flex items-center gap-1.5 border-b-2 transition-colors font-medium',
                compact ? 'px-3 py-1.5 text-[11px]' : 'px-4 py-2.5 text-xs',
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
}

/**
 * Two-row navigation bar. Primary row holds the four most-used routes; advanced row
 * holds Pro/Plus features in a compact style to prevent overflow on small viewports.
 * Billing is omitted — it lives permanently in the header. Lock state uses a tier
 * badge at full opacity so locked items look upgradeable, not broken.
 */
export function AppNav() {
    const pathname = usePathname();
    const { plan } = useAppShell();
    const { withContext } = useSession();

    return (
        <div className="shrink-0 border-b border-border bg-background">
            <div className="flex">
                {PRIMARY_NAV.map((item) => (
                    <NavLink key={item.path} item={item} pathname={pathname} plan={plan} withContext={withContext} />
                ))}
            </div>
            <div className="flex border-t border-border/50">
                {ADVANCED_NAV.map((item) => (
                    <NavLink key={item.path} item={item} pathname={pathname} plan={plan} withContext={withContext} compact />
                ))}
            </div>
        </div>
    );
}
