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

function subscribe(listener: () => void) {
    if (typeof window === 'undefined') return () => {};

    window.addEventListener('popstate', listener);
    window.addEventListener('app:navigate', listener);

    return () => {
        window.removeEventListener('popstate', listener);
        window.removeEventListener('app:navigate', listener);
    };
}

function getLocationSnapshot() {
    if (typeof window === 'undefined') return '/';
    return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

function notifyNavigation() {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event('app:navigate'));
}

function isSpaRuntime() {
    return typeof document !== 'undefined' && Boolean(document.getElementById('root'));
}

function isModifiedEvent(event: MouseEvent<HTMLAnchorElement>) {
    return event.metaKey || event.altKey || event.ctrlKey || event.shiftKey;
}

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

export function useParams<T extends Record<string, string> = Record<string, string>>() {
    return useContext(RouteParamsContext) as T;
}

export function usePathname() {
    useSyncExternalStore(subscribe, getLocationSnapshot, () => '/');
    if (typeof window === 'undefined') return '/';
    return window.location.pathname || '/';
}

export function useSearchParams() {
    useSyncExternalStore(subscribe, getLocationSnapshot, () => '/');
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
}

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
