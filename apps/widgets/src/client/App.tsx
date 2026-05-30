import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { AppShellProvider, useAppShell } from '@/context/app-shell';
import SessionProvider, { useSession } from '@/context/session';
import { Toaster } from '@/components/ui/sonner';
import Link, { navigate, RouteParamsProvider, usePathname } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import FeaturesLayout from '@/src/client/features/layout';
import { FeatureHome } from '@/src/client/components/feature-home/feature-home';

const BillingPage = lazy(() => import('@/src/client/components/billing/billing-page')
    .then((module) => ({ default: module.BillingPage })));
const WidgetsPage = lazy(() => import('@/src/client/features/widgets/page'));
const PlacementsPage = lazy(() => import('@/src/client/features/placements/page'));
const NewPlacementPage = lazy(() => import('@/src/client/features/placements/new/page'));
const AdminTemplateListPage = lazy(() => import('@/src/client/admin/widget-templates/page'));
const NewTemplatePage = lazy(() => import('@/src/client/admin/widget-templates/new/page'));
const AdminTemplateDetailPage = lazy(() => import('@/src/client/admin/widget-templates/[id]/page'));
const EditTemplatePage = lazy(() => import('@/src/client/admin/widget-templates/[id]/edit/page'));
const AdminPageTemplatesPage = lazy(() => import('@/src/client/admin/page-templates/page'));
const PageTemplatesPage = lazy(() => import('@/src/client/features/page-templates/page'));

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

function matchId(pathname: string, pattern: RegExp) {
    const match = pattern.exec(pathname);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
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

function Navigate({ to }: { to: string }) {
    const { withContext } = useSession();

    useEffect(() => {
        navigate(withContext(to), { replace: true });
    }, [to, withContext]);

    return null;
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

function AdminAccessDenied() {
    const { withContext } = useSession();

    return (
        <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Access denied</p>
            <p>This page is only available to the app admin.</p>
            <Link href={withContext('/')} className="text-primary underline underline-offset-4">
                Back to app
            </Link>
        </div>
    );
}

function AdminLayout({ children }: { children: React.ReactNode }) {
    const { plan } = useAppShell();
    const { withContext } = useSession();
    const pathname = normalizePath(usePathname());

    if (!plan) {
        return (
            <div className="flex h-dvh items-center justify-center bg-background text-sm text-muted-foreground">
                Checking access...
            </div>
        );
    }

    if (!plan.isAdmin) {
        return <AdminAccessDenied />;
    }

    const adminNavItems = [
        { href: '/admin/widget-templates', label: 'Widget Templates' },
        { href: '/admin/page-templates', label: 'Page Templates' },
    ];

    return (
        <div className="flex h-dvh flex-col overflow-hidden bg-background">
            <header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-3">
                <div className="flex items-center gap-4">
                    <Link
                        href={withContext('/admin')}
                        className="text-sm font-semibold transition-colors hover:text-primary"
                    >
                        Admin
                    </Link>
                    <nav className="flex items-center gap-1">
                        {adminNavItems.map((item) => {
                            const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
                            return (
                                <Link
                                    key={item.href}
                                    href={withContext(item.href)}
                                    className={cn(
                                        'rounded px-3 py-1.5 text-xs font-medium transition-colors',
                                        isActive
                                            ? 'bg-accent text-foreground'
                                            : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                                    )}
                                >
                                    {item.label}
                                </Link>
                            );
                        })}
                    </nav>
                </div>
                <Link
                    href={withContext('/')}
                    className="text-xs text-muted-foreground transition-colors hover:text-foreground"
                >
                    Back to app
                </Link>
            </header>
            <main className="flex-1 overflow-y-auto">
                {children}
            </main>
        </div>
    );
}

function AdminRouteContent({ pathname }: { pathname: string }) {
    if (pathname === '/admin') {
        return <Navigate to="/admin/widget-templates" />;
    }

    let route: ReactNode;
    const detailId = matchId(pathname, /^\/admin\/widget-templates\/([^/]+)$/);
    const editId = matchId(pathname, /^\/admin\/widget-templates\/([^/]+)\/edit$/);

    if (pathname === '/admin/widget-templates') {
        route = <AdminTemplateListPage />;
    } else if (pathname === '/admin/widget-templates/new') {
        route = <NewTemplatePage />;
    } else if (editId) {
        route = (
            <RouteParamsProvider params={{ id: editId }}>
                <EditTemplatePage />
            </RouteParamsProvider>
        );
    } else if (detailId) {
        route = (
            <RouteParamsProvider params={{ id: detailId }}>
                <AdminTemplateDetailPage />
            </RouteParamsProvider>
        );
    } else if (pathname === '/admin/page-templates') {
        route = <AdminPageTemplatesPage />;
    } else {
        route = <NotFoundRoute />;
    }

    return (
        <AdminLayout>
            <Suspense fallback={<RouteLoading />}>
                {route}
            </Suspense>
        </AdminLayout>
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
    if (pathname.startsWith('/admin')) return <AdminRouteContent pathname={pathname} />;

    let route: ReactNode;

    if (pathname === '/billing') {
        route = <BillingPage />;
    } else if (pathname === '/placements') {
        route = <PlacementsPage />;
    } else if (pathname === '/placements/new') {
        route = <NewPlacementPage />;
    } else if (pathname === '/widgets') {
        route = <WidgetsPage />;
    } else if (pathname === '/templates') {
        // /templates is the nav label path — redirect to the canonical /widgets route.
        return <Navigate to="/widgets" />;
    } else if (pathname === '/page-templates') {
        route = <PageTemplatesPage />;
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
