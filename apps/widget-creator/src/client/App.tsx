/**
 * @module App
 *
 * Root React application component. Wires together the SPA router, session context,
 * app shell, and all route components. Page-level components are code-split with
 * `React.lazy` so the initial JS bundle stays small — only the home page loads eagerly.
 *
 * Routing is handled by `usePathname` from `lib/navigation` (a custom pushState-based
 * router), not React Router or Next.js. Routes are matched by a simple if/else in
 * `FeatureRouteContent`, which keeps the router dependency-free and easy to trace.
 *
 * The `/launch-required` route is shown when the app is accessed directly in a browser
 * without a BC iframe session — a security constraint enforced by SessionProvider.
 */
import { lazy, Suspense, type ReactNode } from 'react';
import { AppShellProvider } from '@/context/app-shell';
import SessionProvider from '@/context/session';
import { Toaster } from '@/components/ui/sonner';
import { RouteParamsProvider, usePathname } from '@/lib/navigation';
import FeaturesLayout from '@/src/client/features/layout';
import { FeatureHome } from '@/src/client/components/feature-home/feature-home';

const BillingPage = lazy(() => import('@/src/client/components/billing/billing-page')
    .then((module) => ({ default: module.BillingPage })));
const WidgetsPage = lazy(() => import('@/src/client/features/widgets/page'));
const NewMerchantTemplatePage = lazy(() => import('@/src/client/features/widgets/new-template/page'));
const EditMerchantTemplatePage = lazy(() => import('@/src/client/features/widgets/templates/[id]/edit/page'));
const PlacementsPage = lazy(() => import('@/src/client/features/placements/page'));
const NewPlacementPage = lazy(() => import('@/src/client/features/placements/new/page'));

/** Strips a trailing slash from the pathname so `/billing/` and `/billing` resolve to the same route. */
function normalizePath(pathname: string) {
    if (pathname.length > 1 && pathname.endsWith('/')) {
        return pathname.slice(0, -1);
    }
    return pathname || '/';
}

/**
 * Reads the BC login URL from the server-injected `window.__ARCANE_APP_CONFIG__` object.
 * This URL is rendered into the HTML shell by the Hono server at request time so the
 * client-side "Go to BC Login" link always points at the correct merchant's control panel.
 */
function getLoginUrl() {
    if (typeof window === 'undefined') return '';
    const config = window as typeof window & {
        __ARCANE_APP_CONFIG__?: { loginUrl?: string | null };
    };
    return config.__ARCANE_APP_CONFIG__?.loginUrl ?? '';
}

/** Extracts and URL-decodes the first capture group from a pathname regex — returns null if not matched. */
function matchId(pathname: string, pattern: RegExp) {
    const match = pattern.exec(pathname);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/**
 * Full-page error screen shown when the app is opened in a standalone browser tab
 * instead of the BC embedded iframe. The BC embed security model requires requests
 * to arrive via the iframe so session cookies can be set with SameSite=None.
 */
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

/** Inline 404 page rendered inside the feature layout when no route matches the current pathname. */
function NotFoundRoute() {
    return (
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
            Page not found.
        </div>
    );
}

/** Suspense fallback shown while a lazy-loaded page component is downloading. */
function RouteLoading() {
    return (
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
            Loading...
        </div>
    );
}

/**
 * The SPA's client-side router. Reads the current pathname from `usePathname` (which
 * subscribes to pushState navigation events) and maps it to a page component. The
 * template edit route extracts the template UUID from the path and injects it into
 * `RouteParamsProvider` so the page can call `useParams()` without prop drilling.
 */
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

    const editId = matchId(pathname, /^\/widgets\/templates\/([^/]+)\/edit$/);
    let route: ReactNode;

    if (pathname === '/billing') {
        route = <BillingPage />;
    } else if (pathname === '/placements') {
        route = <PlacementsPage />;
    } else if (pathname === '/placements/new') {
        route = <NewPlacementPage />;
    } else if (pathname === '/widgets') {
        route = <WidgetsPage />;
    } else if (pathname === '/widgets/new-template') {
        route = <NewMerchantTemplatePage />;
    } else if (editId) {
        route = (
            <RouteParamsProvider params={{ id: editId }}>
                <EditMerchantTemplatePage />
            </RouteParamsProvider>
        );
    } else {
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

/**
 * Application root. Wraps the entire SPA in context providers:
 * - `SessionProvider` — owns the session state and redirects to `/launch-required` when
 *   the app is not in a valid BC embed context.
 * - `AppShellProvider` — manages sidebar state and global shell behaviour.
 * The `Toaster` lives here so it is always mounted and can receive toasts from any route.
 */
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
