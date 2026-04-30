'use client';

import { Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PlanTier } from '@/types';

export type AppTab = 'duplicate' | 'editor' | 'rearrange' | 'multipage';

interface TabConfig {
    id: AppTab;
    label: string;
    requiredTier: PlanTier | null; // null = available to all plans
}

const TABS: TabConfig[] = [
    { id: 'duplicate',  label: 'Duplicate',     requiredTier: null },
    { id: 'editor',     label: 'Widget Editor', requiredTier: 'pro' },
    { id: 'rearrange',  label: 'Rearrange',     requiredTier: 'pro' },
    { id: 'multipage',  label: 'Multi-Page',    requiredTier: 'plus' },
];

const TIER_ORDER: PlanTier[] = ['free', 'starter', 'pro', 'plus'];

function meetsRequirement(tier: PlanTier | undefined, required: PlanTier): boolean {
    const current = TIER_ORDER.indexOf(tier ?? 'free');
    const needed  = TIER_ORDER.indexOf(required);
    return current >= needed;
}

interface Props {
    activeTab: AppTab;
    onTabChange: (tab: AppTab) => void;
    planTier: PlanTier | undefined;
    onUpgradeClick: () => void;
}

/**
 * Top-level tab bar. Tabs gated behind a plan tier show a lock icon and redirect to
 * the billing page instead of switching the active tab.
 */
export function TabBar({ activeTab, onTabChange, planTier, onUpgradeClick }: Props) {
    return (
        <div className="flex shrink-0 border-b border-border bg-background">
            {TABS.map((tab) => {
                const locked = tab.requiredTier !== null && !meetsRequirement(planTier, tab.requiredTier);
                const isActive = activeTab === tab.id;

                return (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                            if (locked) {
                                onUpgradeClick();
                                return;
                            }
                            onTabChange(tab.id);
                        }}
                        className={cn(
                            'flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors',
                            isActive && !locked
                                ? 'border-primary text-foreground'
                                : 'border-transparent text-muted-foreground hover:text-foreground',
                            locked && 'cursor-pointer opacity-60',
                        )}
                    >
                        {tab.label}
                        {locked && <Lock className="size-2.5" />}
                    </button>
                );
            })}
        </div>
    );
}
