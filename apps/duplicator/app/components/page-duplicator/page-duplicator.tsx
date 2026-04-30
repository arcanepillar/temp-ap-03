'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CreditCard, History } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ChannelSelector } from './channel-selector';
import { DuplicateTab } from './duplicate-tab';
import { HistoryDrawer } from './history-drawer';
import { MultiPageTab } from './multi-page-tab';
import { PlanBadge } from './plan-badge';
import { PlanGate } from './plan-gate';
import { RearrangeTab } from './rearrange-tab';
import { TabBar, type AppTab } from './tab-bar';
import { WidgetEditorTab } from './widget-editor-tab';
import { usePlan } from '@/hooks/use-plan';

type BillingRedirectState = 'abandoned' | 'legacy-upgrade' | 'success' | null;

/**
 * Reads the initial tab from the URL search params so tabs survive a browser refresh.
 * Uses window.location directly to avoid Suspense requirements from useSearchParams.
 */
function getInitialTab(): AppTab {
    if (typeof window === 'undefined') return 'duplicate';
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param === 'editor' || param === 'rearrange' || param === 'multipage' || param === 'duplicate') return param;
    return 'duplicate';
}

function getInitialBillingRedirect(): BillingRedirectState {
    if (typeof window === 'undefined') return null;
    const param = new URLSearchParams(window.location.search).get('billing');
    if (param === 'success' || param === 'abandoned' || param === 'legacy-upgrade') {
        return param;
    }
    return null;
}

/**
 * Root shell for the embedded app. Owns only the global concerns shared across all
 * tabs: channel selection, plan state, history, billing navigation, and tab routing.
 * Each tab component manages its own source/destination selection and draft state.
 */
export function PageDuplicator() {
    const { data: plan } = usePlan();

    const [channelId, setChannelId] = useState(1);
    const [activeTab, setActiveTab] = useState<AppTab>(getInitialTab);
    const [showHistory, setShowHistory] = useState(false);
    const handledBillingRedirect = useRef(false);

    const openBilling = () => window.location.assign('/billing');

    const handleTabChange = useCallback((tab: AppTab) => {
        setActiveTab(tab);
        // Sync to URL so the tab survives a refresh without a full router navigation.
        const url = new URL(window.location.href);
        url.searchParams.set('tab', tab);
        window.history.replaceState(null, '', url.toString());
    }, []);

    const handleChannelChange = (id: number) => {
        setChannelId(id);
    };

    useEffect(() => {
        // Checkout return and legacy upgrade redirects come back through the top-level app
        // URL. Handle that signal once on mount, then strip it so refreshes stay clean.
        const billingRedirect = getInitialBillingRedirect();

        if (!billingRedirect || handledBillingRedirect.current) {
            return;
        }

        handledBillingRedirect.current = true;

        if (billingRedirect === 'success') {
            toast.success('Billing updated.');
        } else if (billingRedirect === 'abandoned') {
            toast.error('Billing checkout was not completed.');
        } else {
            toast.message('Upgrade options are available on the Billing page.');
        }

        const url = new URL(window.location.href);
        url.searchParams.delete('billing');
        window.history.replaceState(null, '', url.toString());
    }, []);

    return (
        <div className="flex h-dvh flex-col overflow-hidden bg-background">
            {/* ── Header ── */}
            <header className="flex shrink-0 items-center justify-between border-b border-border bg-background px-4 py-2.5">
                <div className="flex items-center gap-3">
                    <h1 className="text-sm font-semibold tracking-tight">Page Duplicator</h1>
                    <PlanBadge />
                    <ChannelSelector value={channelId} onChange={handleChannelChange} plan={plan} />
                </div>
                <div className="flex items-center gap-1">
                    <PlanGate requiredTier="starter" fallback={null}>
                        <Button variant="ghost" size="sm" onClick={() => setShowHistory(true)}>
                            <History />
                            History
                        </Button>
                    </PlanGate>
                    <Button variant="ghost" size="sm" onClick={openBilling}>
                        <CreditCard />
                        Billing
                    </Button>
                </div>
            </header>

            {/* ── Tab bar ── */}
            <TabBar
                activeTab={activeTab}
                onTabChange={handleTabChange}
                planTier={plan?.tier}
                onUpgradeClick={openBilling}
            />

            {/* ── Active tab ── */}
            {activeTab === 'duplicate' && (
                <DuplicateTab channelId={channelId} plan={plan} />
            )}
            {activeTab === 'editor' && (
                <WidgetEditorTab channelId={channelId} plan={plan} />
            )}
            {activeTab === 'rearrange' && (
                <RearrangeTab channelId={channelId} plan={plan} />
            )}
            {activeTab === 'multipage' && (
                <MultiPageTab channelId={channelId} plan={plan} />
            )}

            <HistoryDrawer isOpen={showHistory} onClose={() => setShowHistory(false)} />
        </div>
    );
}
