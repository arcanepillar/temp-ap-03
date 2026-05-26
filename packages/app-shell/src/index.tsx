/**
 * @module @arcane/app-shell
 * Shared React context that provides BigCommerce channel selection and
 * subscription plan state to all embedded app UI components.
 *
 * BigCommerce multi-storefront apps pass the active `channel_id` in the
 * signed-payload JWT and as a `?channel=` query param. The shell reads this
 * on mount and exposes `channelId` + `setChannelId` so any component can
 * react to channel switches without prop-drilling.
 *
 * `plan` is typed generically (`TPlan`) so each app can define its own plan
 * entitlement shape while still sharing this context.
 */
'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';

/**
 * Values exposed by {@link AppShellProvider} to descendants.
 * @template TPlan - App-specific plan/entitlement shape.
 */
export interface AppShellContextValue<TPlan = unknown> {
  channelId: number;
  /**
   * True once the channel is known to be correct for the current merchant.
   * False on the very first render when no ?channel= param was in the URL and
   * plan data hasn't loaded yet. Hooks that scope requests to a channel should
   * pass a null SWR key until this is true to avoid firing with channel 1 when
   * the merchant's plan covers a different channel.
   */
  channelReady: boolean;
  plan: TPlan | undefined;
  setChannelId: (id: number) => void;
}

const AppShellContext = createContext<AppShellContextValue>({
  channelId: 1,
  channelReady: false,
  plan: undefined,
  setChannelId: () => {},
});

/**
 * Extracts the `channel` query parameter from a URL search string and parses
 * it as an integer. Returns `fallback` (default 1) when the param is absent
 * or not a valid integer.
 *
 * @param search   - URLSearchParams instance, raw query string, or null.
 * @param fallback - Value to return when parsing fails.
 */
export function parseInitialChannelId(
  search: string | URLSearchParams | null | undefined,
  fallback = 1,
) {
  const params =
    typeof search === 'string'
      ? new URLSearchParams(search)
      : search;
  const raw = params?.get('channel');
  const parsed = raw ? parseInt(raw, 10) : Number.NaN;

  return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * Reads the `?channel=` query param from `window.location.search`.
 * Safe to call on the server — returns `fallback` when `window` is undefined
 * (SSR / server components).
 *
 * @param fallback - Returned when called in a server context or when param is absent.
 */
export function readInitialChannelId(fallback = 1) {
  if (typeof window === 'undefined') return fallback;
  return parseInitialChannelId(window.location.search, fallback);
}

/**
 * Extracts the first covered channel from a plan for use as a channel fallback.
 * Returns null when plan is not yet loaded so callers can distinguish "not ready"
 * from "covered by channel 1".
 */
function getFirstCoveredChannel<TPlan>(
  plan: TPlan | undefined,
  getActivatedIds: (p: TPlan) => number[],
  getLockedId: (p: TPlan) => number | null,
): number | null {
  if (!plan) return null;
  const activated = getActivatedIds(plan);
  if (activated.length > 0) return activated[0];
  const locked = getLockedId(plan);
  return locked ?? 1;
}

/**
 * Provides the BigCommerce channel selection and plan context to all
 * descendant components.
 *
 * `defaultChannelId` seeds the initial channel selection from the server-side
 * prop (populated from the signed-payload JWT). On mount, the client reads
 * the `?channel=` URL param so deep-linked views start on the correct channel.
 *
 * `channelReady` is false until the channel is confirmed: immediately true
 * when `?channel=` was in the URL, or true once `plan` loads and the channel
 * is corrected. Hooks should pass a null SWR key while `channelReady` is false.
 *
 * `getActivatedIds` / `getLockedId` let each app teach the provider how to
 * read covered-channel data from its own `TPlan` shape, so the provider can
 * correct the channel without knowing the plan type.
 *
 * @template TPlan - App-specific plan/entitlement shape.
 */
export function AppShellProvider<TPlan>({
  children,
  defaultChannelId = 1,
  plan,
  getActivatedIds = () => [],
  getLockedId = () => null,
}: PropsWithChildren<{
  defaultChannelId?: number;
  plan: TPlan | undefined;
  getActivatedIds?: (plan: TPlan) => number[];
  getLockedId?: (plan: TPlan) => number | null;
}>) {
  // True when ?channel= was present in the URL — channel is authoritative from the start.
  const urlChannelId = readInitialChannelId(0);
  const hasUrlChannel = urlChannelId > 0;

  const [channelId, setChannelId] = useState(() =>
    hasUrlChannel ? urlChannelId : readInitialChannelId(defaultChannelId),
  );
  const [channelReady, setChannelReady] = useState(hasUrlChannel);

  useEffect(() => {
    // URL channel is always correct — nothing to do.
    if (hasUrlChannel) return;
    // Wait for plan data.
    if (!plan) return;

    const firstCovered = getFirstCoveredChannel(plan, getActivatedIds, getLockedId);
    if (firstCovered !== null && firstCovered !== channelId) {
      setChannelId(firstCovered);
    }
    setChannelReady(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  const value = useMemo(
    () => ({ plan, channelId, channelReady, setChannelId }),
    [plan, channelId, channelReady],
  );

  return (
    <AppShellContext.Provider value={value}>
      {children}
    </AppShellContext.Provider>
  );
}

/**
 * Hook that returns the current app shell context.
 * Must be called inside an {@link AppShellProvider} tree.
 *
 * @template TPlan - App-specific plan/entitlement shape.
 */
export function useAppShell<TPlan = unknown>() {
  return useContext(AppShellContext) as AppShellContextValue<TPlan>;
}
