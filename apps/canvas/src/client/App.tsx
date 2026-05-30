/**
 * @module client/App
 * Canvas SPA root — session gating, routing, and lazy-loaded page views.
 *
 * Routes (pathname-based, no router library):
 *   /               — page picker (select a page to edit)
 *   /editor         — GrapesJS editor for the selected page (?pageId=&channelId=)
 *   /billing        — plan selection and billing management
 *   /settings       — store brand settings (color, font, logo)
 *   /launch-required — shown when the app is opened outside the BC iframe
 *
 * GrapesJS is lazy-loaded and code-split so the initial page picker loads fast.
 * Target: <3s to interactive on the page picker, <5s to editor ready.
 */
import { lazy, Suspense } from 'react';
import { Toaster } from 'sonner';
import { ErrorBoundary } from './components/ErrorBoundary';

const PagePicker = lazy(() => import('./components/PagePicker').then((m) => ({ default: m.PagePicker })));
const EditorPage = lazy(() => import('./components/editor/EditorPage').then((m) => ({ default: m.EditorPage })));
const BillingPage = lazy(() => import('./components/billing/BillingPage').then((m) => ({ default: m.BillingPage })));
const SettingsPage = lazy(() => import('./components/SettingsPage').then((m) => ({ default: m.SettingsPage })));

function getLoginUrl(): string {
    const config = window as typeof window & {
        __ARCANE_APP_CONFIG__?: { loginUrl?: string | null };
    };
    return config.__ARCANE_APP_CONFIG__?.loginUrl ?? '';
}

function LaunchRequiredPage() {
    const loginUrl = getLoginUrl();
    return (
        <main className="flex min-h-screen items-center justify-center bg-background px-6">
            <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-10 shadow-xl">
                <p className="text-sm uppercase tracking-[0.3em] text-muted-foreground">
                    Embedded Access Only
                </p>
                <h1 className="mt-4 text-3xl font-semibold tracking-tight text-foreground">
                    Open this app from your BigCommerce admin.
                </h1>
                <p className="mt-4 text-base leading-7 text-muted-foreground">
                    Canvas must be launched from the BigCommerce Apps panel so a valid
                    session can be established inside the admin iframe.
                </p>
                {loginUrl && (
                    <a
                        href={loginUrl}
                        className="mt-8 inline-flex rounded-full border border-border px-5 py-3 text-sm font-medium text-foreground transition hover:bg-muted"
                    >
                        Go to BigCommerce login →
                    </a>
                )}
            </div>
        </main>
    );
}

function AppRoutes() {
    const pathname = window.location.pathname;
    const search = new URLSearchParams(window.location.search);

    // After a BC billing checkout completes, the billing-routes package redirects
    // back to /?billing=success. If the merchant came from the editor, forward them back.
    if (pathname === '/' && search.get('billing') === 'success') {
        const returnTo = sessionStorage.getItem('canvas_billing_returnTo');
        sessionStorage.removeItem('canvas_billing_returnTo');
        if (returnTo && returnTo.startsWith('/editor')) {
            window.location.replace(returnTo);
            return null;
        }
    }

    if (pathname === '/launch-required') {
        return <LaunchRequiredPage />;
    }

    if (pathname === '/editor') {
        const pageId = search.get('pageId');
        const channelId = search.get('channelId');
        if (!pageId || !channelId) {
            // Missing params — redirect to picker.
            window.location.replace('/');
            return null;
        }
        return (
            <ErrorBoundary context="editor" showBack>
                <Suspense fallback={<EditorSkeleton />}>
                    <EditorPage pageId={Number(pageId)} channelId={Number(channelId)} />
                </Suspense>
            </ErrorBoundary>
        );
    }

    if (pathname === '/billing') {
        return (
            <Suspense fallback={<PageSkeleton />}>
                <BillingPage />
            </Suspense>
        );
    }

    if (pathname === '/settings') {
        return (
            <Suspense fallback={<PageSkeleton />}>
                <SettingsPage />
            </Suspense>
        );
    }

    // Default: page picker.
    return (
        <Suspense fallback={<PageSkeleton />}>
            <PagePicker />
        </Suspense>
    );
}

/** Lightweight skeleton shown while GrapesJS is loading. */
function EditorSkeleton() {
    return (
        <div className="flex h-screen items-center justify-center bg-background">
            <div className="text-center">
                <div
                    className="mb-3 h-6 w-6 animate-spin rounded-full border-2 mx-auto"
                    style={{ borderColor: 'var(--editor-border)', borderTopColor: 'var(--editor-accent)' }}
                />
                <p className="text-sm text-muted-foreground">Loading editor…</p>
            </div>
        </div>
    );
}

function PageSkeleton() {
    return (
        <div className="flex h-screen items-center justify-center bg-background">
            <div
                className="h-6 w-6 animate-spin rounded-full border-2"
                style={{ borderColor: 'var(--editor-border)', borderTopColor: 'var(--editor-accent)' }}
            />
        </div>
    );
}

export function App() {
    return (
        // Top-level boundary catches any error not caught by inner boundaries
        // (e.g. crashes in PagePicker, BillingPage, or the router itself).
        <ErrorBoundary context="app">
            <AppRoutes />
            {/*
             * closeButton — every toast gets an ✕ button.
             * duration 3000 — success toasts auto-dismiss after 3s.
             * Error toasts override this to Infinity at each call site.
             */}
            <Toaster richColors position="bottom-right" closeButton toastOptions={{ duration: 3000 }} />
        </ErrorBoundary>
    );
}
