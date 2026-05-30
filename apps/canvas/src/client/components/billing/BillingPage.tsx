/**
 * @module client/components/billing/BillingPage
 * Plan selection and billing management for Canvas.
 *
 * Fetches current plan state from GET /api/billing/status (includes pendingChange,
 * pricing, and subscription dates). Plan actions are routed based on the classified
 * billing change kind:
 *   - upgrade/new_subscription → POST /api/billing/checkout (redirects to BC hosted checkout)
 *   - downgrade                → POST /api/billing/schedule-change (deferred to period end)
 *   - cancel (free)            → POST /api/billing/cancel
 *   - clear stalled checkout   → POST /api/billing/clear-pending-checkout
 *   - cancel scheduled change  → POST /api/billing/cancel-scheduled-change
 *
 * Canvas has no per-channel add-ons — all plan actions use channelIds=[1].
 */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Check, Loader2, ChevronLeft, AlertTriangle, Clock } from 'lucide-react';

// ── Plan catalog (mirrors catalog.ts — kept client-side to classify changes without
// a round-trip, same as the duplicator pattern) ─────────────────────────────────────
const PLAN_RANKS: Record<string, number> = {
    free: 0,
    starter: 10,
    growth: 20,
    pro: 30,
    agency: 40,
};

const PLANS = [
    {
        key: 'free',
        label: 'Free',
        price: '$0',
        description: 'Try Canvas on one page.',
        bullets: ['1 page', 'Basic blocks', 'Canvas badge on published pages'],
    },
    {
        key: 'starter',
        label: 'Starter',
        price: '$19/mo',
        description: 'Edit up to 5 pages with media and templates.',
        bullets: ['5 pages', '500MB media library', '5 revision history', 'Starter templates'],
    },
    {
        key: 'growth',
        label: 'Growth',
        price: '$49/mo',
        description: 'Up to 25 pages with BC product blocks.',
        bullets: ['25 pages', 'BC product blocks', '2GB media', 'Remove Canvas badge'],
        highlighted: true,
    },
    {
        key: 'pro',
        label: 'Pro',
        price: '$99/mo',
        description: 'Unlimited pages with custom HTML and reusable blocks.',
        bullets: ['Unlimited pages', 'Custom HTML block', 'Reusable blocks', '10GB media'],
    },
    {
        key: 'agency',
        label: 'Agency',
        price: '$199/mo',
        description: 'Everything in Pro plus agency-scale storage.',
        bullets: ['Everything in Pro', '20GB media', 'Priority support'],
    },
];

// ── Types ────────────────────────────────────────────────────────────────────────────

interface PendingChange {
    checkoutUrl: string | null;
    effectiveAt: string | null;
    kind: string;
    status: string;
    targetTier: string | null;
}

interface BillingStatus {
    tier: string;
    billingStatus: string;
    subscriptionId: string | null;
    cancelScheduledAt: string | null;
    currentPeriodEnd: string | null;
    trialEndsAt: string | null;
    pendingChange: PendingChange | null;
    pricing: {
        basePrice: number;
        addonPricePerChannel: number;
        extraChannels: number;
        monthlyTotal: number;
    };
}

// ── Helpers ──────────────────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, init);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

function formatDate(iso: string | null | undefined): string {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Client-side billing change classifier — mirrors the server catalog logic.
 * Canvas has no channel add-ons so channel count is always 1; only tier rank matters.
 * Returns 'new_subscription' | 'upgrade' | 'downgrade' | 'cancel' | 'no_change'.
 */
function classifyChange(currentTier: string, targetTier: string, hasSubscription: boolean): string {
    if (currentTier === targetTier) return 'no_change';
    if (targetTier === 'free') return 'cancel';
    const currentRank = PLAN_RANKS[currentTier] ?? 0;
    const targetRank = PLAN_RANKS[targetTier] ?? 0;
    if (!hasSubscription || currentTier === 'free') return 'new_subscription';
    return targetRank > currentRank ? 'upgrade' : 'downgrade';
}

// ── Component ────────────────────────────────────────────────────────────────────────

type PendingAction =
    | { kind: 'select'; tier: string }
    | { kind: 'clear-checkout' }
    | { kind: 'cancel-scheduled' }
    | null;

export function BillingPage() {
    const [billing, setBilling] = useState<BillingStatus | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [pendingAction, setPendingAction] = useState<PendingAction>(null);
    const [cancelConfirmTier, setCancelConfirmTier] = useState<string | null>(null);

    const loadBilling = () => {
        setIsLoading(true);
        apiFetch<BillingStatus>('/api/billing/status')
            .then(setBilling)
            .catch((err) => toast.error(`Failed to load billing: ${(err as Error).message}`))
            .finally(() => setIsLoading(false));
    };

    useEffect(loadBilling, []);

    // ── Action handlers ────────────────────────────────────────────────────────────

    async function selectPlan(planKey: string) {
        if (!billing || planKey === billing.tier) return;

        // Free / cancel flow requires confirmation before firing.
        if (planKey === 'free') {
            setCancelConfirmTier('free');
            return;
        }

        const kind = classifyChange(billing.tier, planKey, Boolean(billing.subscriptionId));
        setPendingAction({ kind: 'select', tier: planKey });
        try {
            if (kind === 'downgrade') {
                // Downgrades are deferred to period-end to avoid mid-cycle refunds.
                const result = await apiFetch<{ effectiveAt?: string }>(
                    '/api/billing/schedule-change',
                    {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        // Canvas always targets channel 1 — no per-channel add-ons.
                        body: JSON.stringify({ planKey, channelIds: [1] }),
                    },
                );
                const label = PLANS.find((p) => p.key === planKey)?.label ?? planKey;
                toast.success(
                    result.effectiveAt
                        ? `Downgrade to ${label} scheduled for ${formatDate(result.effectiveAt)}.`
                        : `Downgrade to ${label} scheduled.`,
                );
                loadBilling();
            } else {
                // Upgrades and new subscriptions open BC hosted checkout immediately.
                const result = await apiFetch<{ checkoutUrl?: string }>(
                    '/api/billing/checkout',
                    {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ planKey, channelIds: [1] }),
                    },
                );
                if (result.checkoutUrl) {
                    // Preserve editor location so App.tsx can return the merchant there after checkout.
                    const referrer = document.referrer
                        ? new URL(document.referrer).pathname + new URL(document.referrer).search
                        : null;
                    if (referrer && referrer.startsWith('/editor')) {
                        sessionStorage.setItem('canvas_billing_returnTo', referrer);
                    }
                    window.location.href = result.checkoutUrl;
                }
            }
        } catch (err) {
            toast.error(`Could not change plan: ${(err as Error).message}`);
        } finally {
            setPendingAction(null);
        }
    }

    async function confirmCancel() {
        setCancelConfirmTier(null);
        setPendingAction({ kind: 'select', tier: 'free' });
        try {
            await apiFetch('/api/billing/cancel', { method: 'POST' });
            toast.success('Subscription cancelled. Paid access continues until your billing period ends.');
            loadBilling();
        } catch (err) {
            toast.error(`Could not cancel: ${(err as Error).message}`);
        } finally {
            setPendingAction(null);
        }
    }

    async function clearPendingCheckout() {
        setPendingAction({ kind: 'clear-checkout' });
        try {
            await apiFetch('/api/billing/clear-pending-checkout', { method: 'POST' });
            toast.success('Pending checkout cleared. You can now start a new one.');
            loadBilling();
        } catch (err) {
            toast.error(`Could not clear checkout: ${(err as Error).message}`);
        } finally {
            setPendingAction(null);
        }
    }

    async function cancelScheduledChange() {
        setPendingAction({ kind: 'cancel-scheduled' });
        try {
            await apiFetch('/api/billing/cancel-scheduled-change', { method: 'POST' });
            toast.success('Scheduled change cancelled.');
            loadBilling();
        } catch (err) {
            toast.error(`Could not cancel scheduled change: ${(err as Error).message}`);
        } finally {
            setPendingAction(null);
        }
    }

    // ── Derived state ──────────────────────────────────────────────────────────────

    const currentTier = billing?.tier ?? 'free';
    const hasSubscription = Boolean(billing?.subscriptionId);
    const isBusy = pendingAction !== null;

    const hasPendingCheckout = billing?.pendingChange?.status === 'pending_checkout';
    const hasScheduledChange = billing?.pendingChange?.status === 'pending_effective_date';
    // Block all plan changes while a checkout is mid-flight.
    const planActionsBlocked = hasPendingCheckout;

    // ── Render ─────────────────────────────────────────────────────────────────────

    if (isLoading) {
        return (
            <div className="flex h-screen items-center justify-center bg-zinc-950">
                <Loader2 size={20} className="animate-spin text-zinc-500" />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-zinc-950 text-zinc-100">
            <header className="flex items-center gap-3 border-b border-zinc-800 px-6 py-3">
                <a href="/" className="flex items-center gap-1 text-xs text-zinc-400 hover:text-white transition">
                    <ChevronLeft size={14} />
                    Pages
                </a>
                <span className="text-zinc-700">/</span>
                <h1 className="text-sm font-semibold">Plans &amp; Billing</h1>
            </header>

            <main className="mx-auto max-w-5xl px-6 py-10 space-y-6">

                {/* ── Pending checkout banner ── */}
                {hasPendingCheckout && (
                    <div className="flex flex-col gap-3 rounded-xl border border-amber-700 bg-amber-950/30 p-4">
                        <div className="flex items-start gap-2">
                            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-400" />
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                                    Checkout pending
                                </p>
                                <p className="mt-1 text-sm text-amber-200">
                                    {billing?.pendingChange?.checkoutUrl
                                        ? 'A checkout is in progress. Finish it or clear it to start a new one.'
                                        : 'A previous checkout did not complete. Clear it to retry.'}
                                </p>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2 pl-5">
                            {billing?.pendingChange?.checkoutUrl && (
                                <button
                                    onClick={() => { window.location.href = billing.pendingChange!.checkoutUrl!; }}
                                    disabled={isBusy}
                                    className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500 disabled:opacity-60 transition"
                                >
                                    Continue checkout
                                </button>
                            )}
                            <button
                                onClick={clearPendingCheckout}
                                disabled={isBusy}
                                className="flex items-center gap-1.5 rounded-lg border border-amber-700 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-900/40 disabled:opacity-60 transition"
                            >
                                {pendingAction?.kind === 'clear-checkout' && <Loader2 size={11} className="animate-spin" />}
                                Clear &amp; start over
                            </button>
                        </div>
                    </div>
                )}

                {/* ── Scheduled downgrade banner ── */}
                {hasScheduledChange && billing?.pendingChange && (
                    <div className="flex flex-col gap-3 rounded-xl border border-zinc-700 bg-zinc-800/40 p-4">
                        <div className="flex items-start gap-2">
                            <Clock size={14} className="mt-0.5 shrink-0 text-zinc-400" />
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                    Scheduled change
                                </p>
                                <p className="mt-1 text-sm text-zinc-200">
                                    {billing.pendingChange.targetTier
                                        ? `Downgrade to ${PLANS.find((p) => p.key === billing.pendingChange?.targetTier)?.label ?? billing.pendingChange.targetTier} takes effect ${formatDate(billing.pendingChange.effectiveAt)}.`
                                        : `Billing change takes effect ${formatDate(billing.pendingChange.effectiveAt)}.`}
                                </p>
                            </div>
                        </div>
                        <div className="pl-5">
                            <button
                                onClick={cancelScheduledChange}
                                disabled={isBusy}
                                className="flex items-center gap-1.5 rounded-lg border border-zinc-600 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700 disabled:opacity-60 transition"
                            >
                                {pendingAction?.kind === 'cancel-scheduled' && <Loader2 size={11} className="animate-spin" />}
                                Cancel scheduled change
                            </button>
                        </div>
                    </div>
                )}

                {/* ── Current plan summary ── */}
                <div className="mb-2 text-center">
                    <h2 className="text-2xl font-bold tracking-tight">Choose your plan</h2>
                    <p className="mt-2 text-sm text-zinc-400">
                        Current plan:{' '}
                        <span className="font-semibold capitalize text-white">{currentTier}</span>
                        {billing?.billingStatus === 'trialing' && (
                            <span className="ml-2 text-amber-400">
                                · Trial ends {formatDate(billing.trialEndsAt)}
                            </span>
                        )}
                        {billing?.currentPeriodEnd && billing.billingStatus !== 'trialing' && (
                            <span className="ml-2 text-zinc-500">
                                · Renews {formatDate(billing.currentPeriodEnd)}
                            </span>
                        )}
                    </p>
                </div>

                {/* ── Plan cards ── */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    {PLANS.map((p) => {
                        const isCurrent = p.key === currentTier;
                        const changeKind = isCurrent ? 'no_change' : classifyChange(currentTier, p.key, hasSubscription);
                        const isThisActionPending = pendingAction?.kind === 'select' && (pendingAction as { kind: 'select'; tier: string }).tier === p.key;

                        let buttonLabel: React.ReactNode = 'Select';
                        if (isCurrent) buttonLabel = 'Current plan';
                        else if (changeKind === 'cancel') buttonLabel = 'Downgrade to Free';
                        else if (changeKind === 'downgrade') buttonLabel = 'Schedule downgrade';
                        else if (changeKind === 'upgrade') buttonLabel = 'Upgrade';
                        else if (changeKind === 'new_subscription') buttonLabel = 'Start plan';

                        if (isThisActionPending) {
                            buttonLabel = (
                                <span className="flex items-center justify-center gap-1.5">
                                    <Loader2 size={12} className="animate-spin" />
                                    {changeKind === 'cancel' ? 'Cancelling…' : changeKind === 'downgrade' ? 'Scheduling…' : 'Starting…'}
                                </span>
                            );
                        }

                        return (
                            <div
                                key={p.key}
                                className={`relative flex flex-col rounded-xl border p-5 transition ${
                                    p.highlighted
                                        ? 'border-indigo-500 bg-indigo-950/20'
                                        : isCurrent
                                        ? 'border-zinc-600 bg-zinc-800/40'
                                        : 'border-zinc-800 bg-zinc-900/40'
                                }`}
                            >
                                {p.highlighted && (
                                    <div className="absolute -top-2.5 left-1/2 -translate-x-1/2">
                                        <span className="rounded-full bg-indigo-600 px-3 py-0.5 text-[10px] font-semibold text-white">
                                            Most popular
                                        </span>
                                    </div>
                                )}

                                <div className="mb-4">
                                    <p className="text-sm font-semibold">{p.label}</p>
                                    <p className="mt-1 text-xl font-bold">{p.price}</p>
                                    <p className="mt-1 text-xs text-zinc-500 leading-relaxed">{p.description}</p>
                                </div>

                                <ul className="flex-1 space-y-1.5 mb-5">
                                    {p.bullets.map((b) => (
                                        <li key={b} className="flex items-start gap-1.5 text-xs text-zinc-400">
                                            <Check size={11} className="mt-0.5 shrink-0 text-indigo-400" />
                                            {b}
                                        </li>
                                    ))}
                                </ul>

                                <button
                                    onClick={() => selectPlan(p.key)}
                                    disabled={isCurrent || planActionsBlocked || isBusy}
                                    className={`w-full rounded-lg py-2 text-xs font-medium transition ${
                                        isCurrent
                                            ? 'bg-zinc-700 text-zinc-400 cursor-default'
                                            : changeKind === 'cancel'
                                            ? 'border border-red-800 text-red-400 hover:bg-red-950/40'
                                            : p.highlighted
                                            ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                                            : 'border border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                                    } disabled:opacity-60`}
                                >
                                    {buttonLabel}
                                </button>
                            </div>
                        );
                    })}
                </div>

                {/* ── Subscription footnote ── */}
                {billing?.subscriptionId && (
                    <p className="text-center text-[11px] text-zinc-600">
                        Managed by BigCommerce · Subscription {billing.subscriptionId}
                    </p>
                )}
            </main>

            {/* ── Cancel confirmation dialog ── */}
            {cancelConfirmTier !== null && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
                    <div className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-zinc-900 p-6 shadow-2xl">
                        <h3 className="text-base font-semibold">Cancel subscription?</h3>
                        <p className="mt-2 text-sm text-zinc-400">
                            You will return to the free plan. Paid access continues until the end of your current billing period.
                        </p>
                        <div className="mt-5 flex justify-end gap-2">
                            <button
                                onClick={() => setCancelConfirmTier(null)}
                                className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition"
                            >
                                Keep plan
                            </button>
                            <button
                                onClick={confirmCancel}
                                className="rounded-lg bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-600 transition"
                            >
                                Yes, cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
