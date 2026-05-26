/**
 * @module navigation
 *
 * Client-side SPA router built for the Hono + Vite embedded app runtime. Replaces
 * Next.js routing primitives (useRouter, Link, usePathname, useSearchParams,
 * useParams) with drop-in equivalents that work against the browser History API.
 *
 * The BigCommerce embedded app shell renders a single-page SPA — there is no
 * server-side routing for navigation events. All route changes are pushState/replaceState
 * calls, and the app:navigate custom event is used as the notification bus so
 * useSyncExternalStore subscribers re-render on navigation.
 *
 * Cross-origin navigations always fall through to window.location.assign so BC admin
 * panel links and external checkout URLs work correctly.
 */
'use client';

import {
    createContext,
    forwardRef,
    type AnchorHTMLAttributes,
    type MouseEvent,
    type PropsWithChildren,
    useContext,
    useMemo,
    useSyncExternalStore,
} from 'react';

/**
 * Supported href formats. A plain string is used as-is; an object form allows
 * structured query params that are serialized via URLSearchParams, ensuring
 * null/undefined values are omitted automatically.
 */
export type NavigationHref = string | {
    pathname: string;
    query?: Record<string, string | number | boolean | null | undefined>;
};

type RouterOptions = {
    replace?: boolean;
};

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
    href: NavigationHref;
    prefetch?: boolean;
    replace?: boolean;
};

const RouteParamsContext = createContext<Record<string, string>>({});

/**
 * Serializes a NavigationHref to a string URL. Object hrefs are converted to
 * pathname + query string, omitting any null/undefined param values.
 */
function hrefToString(href: NavigationHref) {
    if (typeof href === 'string') return href;

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(href.query ?? {})) {
        if (value !== undefined && value !== null) {
            params.set(key, String(value));
        }
    }

    const query = params.toString();
    return query ? `${href.pathname}?${query}` : href.pathname;
}

/**
 * useSyncExternalStore subscriber for the current URL. Listens to both the browser
 * popstate event (back/forward) and the custom app:navigate event (pushState calls).
 */
function subscribe(listener: () => void) {
    if (typeof window === 'undefined') return () => {};

    window.addEventListener('popstate', listener);
    window.addEventListener('app:navigate', listener);

    return () => {
        window.removeEventListener('popstate', listener);
        window.removeEventListener('app:navigate', listener);
    };
}

/** Returns the full current URL as a string, including pathname, search, and hash. */
function getLocationSnapshot() {
    if (typeof window === 'undefined') return '/';
    return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

/**
 * Dispatches the app:navigate event after a pushState/replaceState call so all
 * useSyncExternalStore subscribers (usePathname, useSearchParams) re-render.
 * The browser does not dispatch popstate for programmatic history mutations.
 */
function notifyNavigation() {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event('app:navigate'));
}

/**
 * Returns true when running inside the SPA shell (root element exists).
 * Used to decide between pushState navigation and a full page navigation.
 * In SSR and non-SPA contexts (e.g. server-rendered error pages) this returns false.
 */
function isSpaRuntime() {
    return typeof document !== 'undefined' && Boolean(document.getElementById('root'));
}

/**
 * Returns true when a click event includes a modifier key that signals the user
 * wants to open the link in a new tab, window, or trigger browser behavior.
 * These events must not be intercepted by the SPA router.
 */
function isModifiedEvent(event: MouseEvent<HTMLAnchorElement>) {
    return event.metaKey || event.altKey || event.ctrlKey || event.shiftKey;
}

/**
 * Programmatic navigation. Performs a pushState (or replaceState with `options.replace`)
 * when inside the SPA runtime, or falls through to window.location for cross-origin URLs
 * and non-SPA contexts. Always normalizes the href against the current origin so relative
 * paths and object hrefs work consistently.
 */
export function navigate(href: NavigationHref, options: RouterOptions = {}) {
    if (typeof window === 'undefined') return;

    const target = hrefToString(href);
    const targetUrl = new URL(target, window.location.href);

    if (targetUrl.origin !== window.location.origin) {
        window.location.assign(targetUrl.toString());
        return;
    }

    if (!isSpaRuntime()) {
        if (options.replace) {
            window.location.replace(targetUrl.toString());
        } else {
            window.location.assign(targetUrl.toString());
        }
        return;
    }

    if (options.replace) {
        window.history.replaceState(null, '', targetUrl.toString());
    } else {
        window.history.pushState(null, '', targetUrl.toString());
    }

    notifyNavigation();
}

/**
 * Drop-in replacement for Next.js Link. Intercepts clicks and delegates to the
 * SPA navigate function when appropriate, falling through to the native anchor
 * behavior for modified clicks, downloads, and external URLs. `prefetch` is
 * accepted but intentionally ignored since the SPA has no route-level prefetch.
 */
const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
    { href, onClick, replace, target, download, prefetch, ...props },
    ref,
) {
    void prefetch;
    const hrefString = hrefToString(href);

    return (
        <a
            {...props}
            download={download}
            href={hrefString}
            ref={ref}
            target={target}
            onClick={(event) => {
                onClick?.(event);
                if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    isModifiedEvent(event) ||
                    download ||
                    (target && target !== '_self')
                ) {
                    return;
                }

                const targetUrl = new URL(hrefString, window.location.href);
                if (targetUrl.origin !== window.location.origin) return;
                if (!isSpaRuntime()) return;

                event.preventDefault();
                navigate(href, { replace });
            }}
        />
    );
});

/**
 * Provides route params (e.g. the `id` segment in /widgets/templates/:id/edit)
 * to descendant components via context. The App component sets this up around
 * matched parametric routes.
 */
export function RouteParamsProvider({
    children,
    params,
}: PropsWithChildren<{ params: Record<string, string> }>) {
    return (
        <RouteParamsContext.Provider value={params}>
            {children}
        </RouteParamsContext.Provider>
    );
}

/** Returns the current route params from the nearest RouteParamsProvider. */
export function useParams<T extends Record<string, string> = Record<string, string>>() {
    return useContext(RouteParamsContext) as T;
}

/**
 * Returns the current URL pathname. Subscribes to both browser popstate events
 * and app:navigate events so it re-renders after every SPA navigation.
 */
export function usePathname() {
    useSyncExternalStore(subscribe, getLocationSnapshot, () => '/');
    if (typeof window === 'undefined') return '/';
    return window.location.pathname || '/';
}

/**
 * Returns the current URLSearchParams. Subscribes to navigation events so
 * consumers (e.g. SessionProvider reading ?context=) stay up to date after
 * SPA navigations that include query string changes.
 */
export function useSearchParams() {
    useSyncExternalStore(subscribe, getLocationSnapshot, () => '/');
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
}

/**
 * Returns a stable router object with push/replace/back/forward/refresh methods.
 * Memoized so it can safely be passed as a stable dependency to useEffect or useCallback.
 * Refresh in SPA mode fires app:navigate to trigger re-renders without a full page reload.
 */
export function useRouter() {
    return useMemo(() => ({
        back: () => window.history.back(),
        forward: () => window.history.forward(),
        push: (href: NavigationHref) => navigate(href),
        refresh: () => {
            if (isSpaRuntime()) {
                notifyNavigation();
            } else {
                window.location.reload();
            }
        },
        replace: (href: NavigationHref) => navigate(href, { replace: true }),
    }), []);
}

export default Link;
