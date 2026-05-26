import { lazy, Suspense, type ReactNode } from 'react';
import { AppShellProvider, useAppShell } from '@/context/app-shell';
import SessionProvider from '@/context/session';
import { Toaster } from '@/components/ui/sonner';
import { usePathname } from '@/lib/navigation';
import FeaturesLayout from '@/src/client/features/layout';
import { FeatureHome } from '@/src/client/components/feature-home/feature-home';
import { PlanGate } from '@/src/client/components/page-duplicator/plan-gate';

const BillingPage = lazy(() => import('@/src/client/components/page-duplicator/billing-page')
    .then((module) => ({ default: module.BillingPage })));
const ComparePage = lazy(() => import('@/src/client/components/compare/compare-page')
    .then((module) => ({ default: module.ComparePage })));
const DuplicateTab = lazy(() => import('@/src/client/components/page-duplicator/duplicate-tab')
    .then((module) => ({ default: module.DuplicateTab })));
const HistoryPage = lazy(() => import('@/src/client/components/history/history-page')
    .then((module) => ({ default: module.HistoryPage })));
const LayoutsPage = lazy(() => import('@/src/client/components/layouts/layouts-page')
    .then((module) => ({ default: module.LayoutsPage })));
const MultiPageTab = lazy(() => import('@/src/client/components/page-duplicator/multi-page-tab')
    .then((module) => ({ default: module.MultiPageTab })));
const RearrangeTab = lazy(() => import('@/src/client/components/page-duplicator/rearrange-tab')
    .then((module) => ({ default: module.RearrangeTab })));
const RestorePage = lazy(() => import('@/src/client/components/restore/restore-page')
    .then((module) => ({ default: module.RestorePage })));
const WidgetEditorTab = lazy(() => import('@/src/client/components/page-duplicator/widget-editor-tab')
    .then((module) => ({ default: module.WidgetEditorTab })));

function normalizePath(pathname: string) {
    if (pathname.length > 1 && pathname.endsWith('/')) {
        return pathname.slice(0, -1);
    }
    return pathname || '/';
}

function getLoginUrl() {
    if (typeof window === 'undefined') return '';
    const config = window as typeof window & {
        __ARCANE_APP_CONFIG__?: { loginUrl?: string | null };
    };
    return config.__ARCANE_APP_CONFIG__?.loginUrl ?? '';
}

function LaunchRequiredPage() {
    const loginUrl = getLoginUrl();

    return (
        <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-6 text-zinc-50">
            <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-white/5 p-10 shadow-2xl backdrop-blur">
                <p className="text-sm uppercase tracking-[0.3em] text-zinc-400">
                    Embedded Access Only
                </p>
                <h1 className="mt-4 text-3xl font-semibold tracking-tight">
                    Open this app from your BigCommerce admin.
                </h1>
                <p className="mt-4 text-base leading-7 text-zinc-300">
                    Direct standalone access is blocked. Launch the app from the BigCommerce Apps
                    panel so the request is embedded and a valid app session can be established.
                </p>
                {loginUrl ? (
                    <a
                        className="mt-8 inline-flex rounded-full border border-white/15 px-5 py-3 text-sm font-medium text-white transition hover:bg-white/10"
                        href={loginUrl}
                        rel="noopener noreferrer"
                        target="_blank"
                    >
                        Go to BigCommerce Login
                    </a>
                ) : null}
            </div>
        </main>
    );
}

function DuplicateRoute() {
    const { channelId, plan } = useAppShell();
    return <DuplicateTab channelId={channelId} plan={plan} />;
}

function MultiPageRoute() {
    const { channelId, plan } = useAppShell();
    return (
        <PlanGate requiredTier="plus">
            <MultiPageTab channelId={channelId} plan={plan} />
        </PlanGate>
    );
}

function RearrangeRoute() {
    const { channelId, plan } = useAppShell();
    return (
        <PlanGate requiredTier="pro">
            <RearrangeTab channelId={channelId} plan={plan} />
        </PlanGate>
    );
}

function EditorRoute() {
    const { channelId, plan } = useAppShell();
    return (
        <PlanGate requiredTier="pro">
            <WidgetEditorTab channelId={channelId} plan={plan} />
        </PlanGate>
    );
}

function NotFoundRoute() {
    return (
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
            Page not found.
        </div>
    );
}

function RouteLoading() {
    return (
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
            Loading...
        </div>
    );
}

function FeatureRouteContent() {
    const pathname = normalizePath(usePathname());

    if (pathname === '/') {
        return (
            <FeaturesLayout>
                <Suspense fallback={<RouteLoading />}>
                    <FeatureHome />
                </Suspense>
            </FeaturesLayout>
        );
    }
    if (pathname === '/launch-required') return <LaunchRequiredPage />;

    let route: ReactNode;
    switch (pathname) {
        case '/billing':
            route = <BillingPage />;
            break;
        case '/compare':
            route = (
                <PlanGate requiredTier="pro">
                    <ComparePage />
                </PlanGate>
            );
            break;
        case '/duplicate':
            route = <DuplicateRoute />;
            break;
        case '/editor':
            route = <EditorRoute />;
            break;
        case '/history':
            route = (
                <PlanGate requiredTier="starter">
                    <HistoryPage />
                </PlanGate>
            );
            break;
        case '/layouts':
            route = (
                <PlanGate requiredTier="pro">
                    <LayoutsPage />
                </PlanGate>
            );
            break;
        case '/multipage':
            route = <MultiPageRoute />;
            break;
        case '/rearrange':
            route = <RearrangeRoute />;
            break;
        case '/restore':
            route = (
                <PlanGate requiredTier="starter">
                    <RestorePage />
                </PlanGate>
            );
            break;
        default:
            route = <NotFoundRoute />;
    }

    return (
        <FeaturesLayout>
            <Suspense fallback={<RouteLoading />}>
                {route}
            </Suspense>
        </FeaturesLayout>
    );
}

export function App() {
    return (
        <SessionProvider>
            <AppShellProvider>
                <FeatureRouteContent />
            </AppShellProvider>
            <Toaster richColors closeButton />
        </SessionProvider>
    );
}
