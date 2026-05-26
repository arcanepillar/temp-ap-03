/**
 * @module @arcane/billing
 * App-agnostic billing catalog engine for BigCommerce embedded apps.
 *
 * This package is the single source of truth for plan definitions, pricing
 * math, checkout quotes, and entitlement checks. It is intentionally
 * framework-free — no React, no Prisma, no BigCommerce API calls — so it can
 * be imported in both server route handlers and browser components.
 *
 * Typical flow:
 * 1. Each app defines its catalog with `defineBillingCatalog`.
 * 2. Before checkout, call `quoteBillingPlan` to compute the price.
 * 3. After a BC webhook, call `resolveBillingProductLevel` to map the BC
 *    product level back to the app's plan key.
 * 4. At render time, call `getPlanEntitlements` or `canUseFeature` to gate UI.
 */

/** BigCommerce Unified Billing recurrence intervals. `ONCE` is for one-time charges. */
export type BillingInterval = 'MONTH' | 'ANNUAL' | 'QUARTER' | 'SEMIANNUAL' | 'ONCE';

/** The only currency supported by BigCommerce Unified Billing at this time. */
export type BillingCurrencyCode = 'USD';

/**
 * The kind of billing change being requested or recorded.
 *
 * Used to distinguish first-time purchases from plan or seat changes so that
 * the correct BC checkout flow and UI copy are applied.
 */
export type BillingChangeKind =
  | 'initial_purchase'
  | 'upgrade'
  | 'add_channels'
  | 'downgrade'
  | 'remove_channels'
  | 'cancel';

/**
 * Outcome of reconciling a BC `productLevel` string against the local catalog.
 *
 * `ok` — the product level matched a known plan.
 * `unknown_product_level` — BC returned a level not in the catalog; the app
 *   should fall back to the free plan and flag the record for review.
 */
export type ReconciliationStatus = 'ok' | 'unknown_product_level';

/** A plan price entry specifying the amount in cents, currency, and billing interval. */
export type PlanPrice = {
  amountCents: number;
  currencyCode: BillingCurrencyCode;
  interval: BillingInterval;
};

/**
 * Defines how a plan handles multi-channel seat billing.
 *
 * `mode` controls which channels the app grants access to:
 * - `'none'` — no channel concept; always granted.
 * - `'selected_with_addons'` — `includedChannels` are included in base price; extras cost `addonPriceCents`.
 * - `'tier_cap'` — plan enforces a hard `maxChannels` ceiling.
 * - `'all_eligible'` — all eligible channels are always included.
 *
 * `freeMode` describes how the free plan restricts channel selection.
 */
export type ChannelPolicy = {
  addonPriceCents?: Partial<Record<BillingInterval, number>>;
  freeMode?: 'first_use_lock' | 'primary_channel_only' | 'selected_channel' | 'all_channels';
  includedChannels: number;
  maxChannels?: null | number;
  mode: 'none' | 'selected_with_addons' | 'tier_cap' | 'all_eligible';
};

/**
 * A single plan in a billing catalog.
 *
 * `key` is the stable internal identifier used in the app's database and UI.
 * `providerProductLevel` is the corresponding value sent to BigCommerce when
 * creating a checkout; omit it for free plans.
 * `rank` determines upgrade/downgrade direction: higher rank = higher tier.
 */
export type PlanDefinition<
  PlanKey extends string = string,
  Entitlements extends object = Record<string, unknown>,
> = {
  channelPolicy: ChannelPolicy;
  description: string;
  entitlements: Entitlements;
  featureBullets: string[];
  isFree?: boolean;
  key: PlanKey;
  label: string;
  prices: Partial<Record<BillingInterval, PlanPrice>>;
  providerProductLevel?: string;
  rank: number;
  trialDays?: number;
  visible?: boolean;
};

/**
 * The full billing catalog for an app.
 *
 * Must contain exactly one free plan. All paid plans must have a price for
 * `defaultInterval` and a `providerProductLevel`. Enforced by `validateBillingCatalog`.
 */
export type BillingCatalog<
  PlanKey extends string = string,
  Entitlements extends object = Record<string, unknown>,
> = {
  appName: string;
  appSlug: string;
  defaultCurrencyCode: BillingCurrencyCode;
  defaultInterval: BillingInterval;
  plans: readonly PlanDefinition<PlanKey, Entitlements>[];
  version: string;
};

/**
 * A computed checkout quote ready to be passed to `createCheckout`.
 *
 * All monetary values are in cents to avoid floating-point rounding errors
 * during arithmetic. Convert to dollars for display only.
 */
export type BillingQuote<PlanKey extends string = string> = {
  addonPricePerChannelCents: number;
  basePriceCents: number;
  channelIds: number[];
  currencyCode: BillingCurrencyCode;
  extraChannelCount: number;
  interval: BillingInterval;
  planKey: PlanKey;
  providerProductLevel: string;
  totalCents: number;
  trialDays?: number;
};

/**
 * Result of mapping a BigCommerce `productLevel` string back to a local plan key.
 *
 * Always returns a valid `planKey` (falling back to free) so callers never
 * receive `null` even when the BC API returns an unexpected product level.
 */
export type ProductLevelResolution<PlanKey extends string = string> = {
  matched: boolean;
  normalizedProductLevel: string;
  planKey: PlanKey;
  reconciliationStatus: ReconciliationStatus;
};

/** Snapshot of the merchant's current billing state as tracked in the app's own database. */
export type CurrentBillingPlan = {
  activatedChannelIds: number[];
  channelCount: number;
  planKey: string;
  subscriptionId: null | string;
};

/**
 * Minimal shape of a BigCommerce channel object.
 *
 * Accepts both snake_case (raw BC API) and camelCase (transformed) field names
 * so the same filter function works regardless of how the caller fetched channels.
 */
export type BigCommerceChannelLike = {
  id: number | string;
  is_listable_from_ui?: boolean;
  isListableFromUi?: boolean;
  platform?: null | string;
  status?: null | string;
  type?: null | string;
};

/**
 * Defines and validates a billing catalog at module load time.
 *
 * Use this instead of a plain object literal so that catalog invariants
 * (one free plan, all paid plans have pricing and provider levels, no duplicate
 * keys or ranks) are enforced before runtime errors can reach users.
 */
export function defineBillingCatalog<
  const PlanKey extends string,
  Entitlements extends object,
>(catalog: BillingCatalog<PlanKey, Entitlements>): BillingCatalog<PlanKey, Entitlements> {
  validateBillingCatalog(catalog);
  return catalog;
}

/**
 * Validates a billing catalog and throws if any invariant is violated.
 *
 * Checks:
 * - No duplicate plan keys or ranks.
 * - Exactly one free plan.
 * - All paid plans have a price for the catalog's default interval.
 * - All paid plans have a `providerProductLevel`.
 * - All prices have non-negative integer cent amounts.
 *
 * Called automatically by `defineBillingCatalog`; exposed separately for use
 * in tests and CI catalog linting.
 */
export function validateBillingCatalog(catalog: BillingCatalog<string, object>): void {
  const keys = new Set<string>();
  const ranks = new Set<number>();
  let freePlanCount = 0;

  for (const plan of catalog.plans) {
    if (keys.has(plan.key)) {
      throw new Error(`Duplicate billing plan key: ${plan.key}`);
    }
    keys.add(plan.key);

    if (ranks.has(plan.rank)) {
      throw new Error(`Duplicate billing plan rank: ${plan.rank}`);
    }
    ranks.add(plan.rank);

    if (plan.isFree) {
      freePlanCount += 1;
    } else {
      const defaultPrice = plan.prices[catalog.defaultInterval];
      if (!defaultPrice) {
        throw new Error(`Paid billing plan ${plan.key} is missing ${catalog.defaultInterval} pricing`);
      }
      if (!plan.providerProductLevel) {
        throw new Error(`Paid billing plan ${plan.key} is missing providerProductLevel`);
      }
    }

    for (const price of Object.values(plan.prices)) {
      if (!price) continue;
      if (!Number.isInteger(price.amountCents) || price.amountCents < 0) {
        throw new Error(`Billing plan ${plan.key} has an invalid price`);
      }
    }
  }

  if (freePlanCount !== 1) {
    throw new Error('A billing catalog must contain exactly one free plan');
  }
}

/**
 * Normalises any plan key or product level string to a lowercase slug.
 *
 * BC product levels can carry version suffixes (e.g. `"pro:v2"`). Only the
 * first colon-delimited segment is the meaningful key. Falls back to `'free'`
 * if the string is empty or whitespace-only after splitting.
 */
export function normalizePlanKey(value: string): string {
  return value.split(':')[0]?.trim().toLowerCase() || 'free';
}

/**
 * Deduplicates, coerces, and sorts a raw channel ID array.
 *
 * Input values may be strings (e.g. from URL query params) or numbers. Any
 * non-positive-integer value is discarded. Output is sorted ascending so
 * channel lists are deterministic in DB queries and comparisons.
 */
export function normalizeChannelIds(channelIds: readonly unknown[]): number[] {
  return [...new Set(
    channelIds
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0),
  )].sort((a, b) => a - b);
}

/**
 * Returns the free plan definition from a catalog.
 *
 * Throws if the catalog somehow has no free plan — which should never happen
 * after passing through `validateBillingCatalog`, but is a useful safety net.
 */
export function getFreePlan<
  PlanKey extends string,
  Entitlements extends object,
>(catalog: BillingCatalog<PlanKey, Entitlements>): PlanDefinition<PlanKey, Entitlements> {
  const plan = catalog.plans.find((candidate) => candidate.isFree);
  if (!plan) {
    throw new Error('Billing catalog is missing a free plan');
  }
  return plan;
}

/**
 * Looks up a plan by its key. Returns `null` if not found so callers can
 * handle unknown keys gracefully (e.g. fall back to free plan).
 */
export function getPlan<
  PlanKey extends string,
  Entitlements extends object,
>(
  catalog: BillingCatalog<PlanKey, Entitlements>,
  planKey: string,
): PlanDefinition<PlanKey, Entitlements> | null {
  return catalog.plans.find((plan) => plan.key === planKey) ?? null;
}

/**
 * Returns visible plans sorted by rank ascending (lowest tier first).
 *
 * Plans with `visible: false` are excluded — they exist in the catalog for
 * entitlement resolution but should not be presented in upgrade UI.
 */
export function getVisiblePlans<
  PlanKey extends string,
  Entitlements extends object,
>(catalog: BillingCatalog<PlanKey, Entitlements>): PlanDefinition<PlanKey, Entitlements>[] {
  return catalog.plans
    .filter((plan) => plan.visible !== false)
    .sort((a, b) => a.rank - b.rank);
}

/** Returns visible paid plans sorted by rank ascending, excluding the free plan. */
export function getPaidPlans<
  PlanKey extends string,
  Entitlements extends object,
>(catalog: BillingCatalog<PlanKey, Entitlements>): PlanDefinition<PlanKey, Entitlements>[] {
  return getVisiblePlans(catalog).filter((plan) => !plan.isFree);
}

/**
 * Returns the price entry for a plan at the given interval.
 * Returns `null` when the plan does not offer that interval (e.g. annual pricing on a monthly-only plan).
 */
export function getPlanPrice(
  plan: PlanDefinition<string, object>,
  interval: BillingInterval,
): PlanPrice | null {
  return plan.prices[interval] ?? null;
}

/**
 * Returns the per-channel add-on price in cents for a given interval.
 *
 * Returns `0` when the plan has no add-on pricing, which is correct for
 * `mode: 'none'` and `mode: 'all_eligible'` channel policies.
 */
export function getChannelAddonPriceCents(
  plan: PlanDefinition<string, object>,
  interval: BillingInterval,
): number {
  return plan.channelPolicy.addonPriceCents?.[interval] ?? 0;
}

/**
 * Computes a checkout quote for the given plan key, channel selection, and interval.
 *
 * The quote breaks down the total into base price and per-channel add-on so the
 * UI can show a transparent pricing breakdown. All amounts are in cents.
 *
 * Throws if:
 * - The plan key is not found or refers to the free plan (free plans have no checkout).
 * - The plan does not support the requested interval.
 * - No valid channel IDs are provided after normalization.
 *
 * `includedChannels` is clamped to at least 1 to avoid negative extra channel counts
 * when the policy value is 0 (should not happen in a valid catalog but defensive).
 */
export function quoteBillingPlan<
  PlanKey extends string,
  Entitlements extends object,
>(
  catalog: BillingCatalog<PlanKey, Entitlements>,
  input: {
    channelIds: readonly unknown[];
    interval?: BillingInterval;
    planKey: PlanKey | string;
  },
): BillingQuote<PlanKey> {
  const interval = input.interval ?? catalog.defaultInterval;
  const plan = getPlan(catalog, input.planKey);

  if (!plan || plan.isFree) {
    throw new Error(`Billing checkout requires a paid plan key: ${input.planKey}`);
  }

  const price = getPlanPrice(plan, interval);
  if (!price) {
    throw new Error(`Billing plan ${plan.key} does not support ${interval}`);
  }

  const channelIds = normalizeChannelIds(input.channelIds);
  if (channelIds.length === 0) {
    throw new Error('Billing quote requires at least one channel');
  }

  const includedChannels = Math.max(1, plan.channelPolicy.includedChannels);
  const extraChannelCount = Math.max(0, channelIds.length - includedChannels);
  const addonPricePerChannelCents = getChannelAddonPriceCents(plan, interval);

  return {
    addonPricePerChannelCents,
    basePriceCents: price.amountCents,
    channelIds,
    currencyCode: price.currencyCode,
    extraChannelCount,
    interval,
    planKey: plan.key,
    providerProductLevel: plan.providerProductLevel ?? plan.key,
    totalCents: price.amountCents + extraChannelCount * addonPricePerChannelCents,
    trialDays: plan.trialDays,
  };
}

/**
 * Determines the kind of billing change the merchant is requesting.
 *
 * Returns `null` when the requested plan and channel count are identical to the
 * current state — i.e. no change is needed and no checkout should be created.
 *
 * Channel count comparison uses the actual `activatedChannelIds` array when
 * present (more accurate for add-on billing) and falls back to `channelCount`
 * for stores that were migrated before the activated IDs were captured.
 *
 * Free plan targets are never routed to BC checkout; the calling code should
 * handle cancellation separately.
 */
export function classifyBillingChange(
  catalog: BillingCatalog<string, object>,
  currentPlan: CurrentBillingPlan,
  targetPlanKey: string,
  targetChannelIds: readonly unknown[],
): BillingChangeKind | null {
  const normalizedTargetChannels = normalizeChannelIds(targetChannelIds);
  const currentDefinition = getPlan(catalog, currentPlan.planKey) ?? getFreePlan(catalog);
  const targetDefinition = getPlan(catalog, targetPlanKey) ?? getFreePlan(catalog);
  const currentChannelCount = currentDefinition.isFree
    ? 1
    : currentPlan.activatedChannelIds.length > 0
      ? normalizeChannelIds(currentPlan.activatedChannelIds).length
      : Math.max(1, currentPlan.channelCount);
  const targetChannelCount = targetDefinition.isFree ? 1 : normalizedTargetChannels.length;

  if (!currentPlan.subscriptionId && !targetDefinition.isFree) {
    return 'initial_purchase';
  }

  if (targetDefinition.rank > currentDefinition.rank) {
    return 'upgrade';
  }

  if (targetDefinition.rank < currentDefinition.rank) {
    return 'downgrade';
  }

  if (targetChannelCount > currentChannelCount) {
    return 'add_channels';
  }

  if (targetChannelCount < currentChannelCount) {
    return 'remove_channels';
  }

  return null;
}

/**
 * Maps a raw BigCommerce `productLevel` string to the app's internal plan key.
 *
 * BC can return the product level in several forms — the full `providerProductLevel`
 * value, the normalised key, or an unknown string from a future catalog version.
 * This function tries all three matching strategies before falling back to free.
 *
 * The `reconciliationStatus` field signals when the BC subscription has a product
 * level that no longer exists in the catalog (e.g. after a plan rename), so the
 * app can surface an admin alert without silently misclassifying the merchant.
 */
export function resolveBillingProductLevel<
  PlanKey extends string,
  Entitlements extends object,
>(
  catalog: BillingCatalog<PlanKey, Entitlements>,
  productLevel: null | string | undefined,
): ProductLevelResolution<PlanKey> {
  const normalizedProductLevel = normalizePlanKey(productLevel ?? '');
  const freePlan = getFreePlan(catalog);

  if (normalizedProductLevel === 'free') {
    return {
      matched: true,
      normalizedProductLevel,
      planKey: freePlan.key,
      reconciliationStatus: 'ok',
    };
  }

  const plan = catalog.plans.find((candidate) =>
    candidate.providerProductLevel === productLevel
    || candidate.providerProductLevel === normalizedProductLevel
    || candidate.key === normalizedProductLevel,
  );

  if (!plan) {
    return {
      matched: false,
      normalizedProductLevel,
      planKey: freePlan.key,
      reconciliationStatus: 'unknown_product_level',
    };
  }

  return {
    matched: true,
    normalizedProductLevel,
    planKey: plan.key,
    reconciliationStatus: 'ok',
  };
}

/**
 * Returns the entitlements for the given plan key.
 *
 * Falls back to the free plan's entitlements if `planKey` is not found in the
 * catalog — this is the safe default when a store's plan key is stale or
 * the catalog has been updated since the subscription was created.
 */
export function getPlanEntitlements<
  PlanKey extends string,
  Entitlements extends object,
>(
  catalog: BillingCatalog<PlanKey, Entitlements>,
  planKey: string,
): Entitlements {
  return (getPlan(catalog, planKey) ?? getFreePlan(catalog)).entitlements;
}

/**
 * Checks whether a plan's entitlements include a specific boolean feature flag.
 *
 * Returns `false` for absent or non-boolean entitlement values rather than
 * throwing, so feature gating calls are always safe even with stale plan data.
 */
export function canUseFeature(
  catalog: BillingCatalog<string, object>,
  planKey: string,
  feature: string,
): boolean {
  const entitlements = getPlanEntitlements(catalog, planKey) as Record<string, unknown>;
  return entitlements[feature] === true;
}

/** Converts a whole-cent amount to a decimal dollar amount for display. */
export function centsToDollars(cents: number): number {
  return cents / 100;
}

/** Converts a dollar amount to whole cents, rounding to the nearest cent. */
export function dollarsToCents(dollars: number): number {
  return Math.round(dollars * 100);
}

/**
 * Builds the human-readable description string for a checkout.
 *
 * This string appears on the BigCommerce checkout page and in the merchant's
 * billing history, so it should be concise and recognisable.
 */
export function buildCheckoutDescription(
  catalog: BillingCatalog<string, object>,
  quote: BillingQuote,
): string {
  const plan = getPlan(catalog, quote.planKey);
  const label = plan?.label ?? quote.planKey;
  return `${label} plan for ${quote.channelIds.length} channel${quote.channelIds.length === 1 ? '' : 's'}`;
}

/**
 * Returns `true` if a BigCommerce channel should be offered as a billable seat.
 *
 * Channels are eligible when they are active, listable from the UI, and are of
 * a storefront type. This mirrors the eligibility logic that BigCommerce applies
 * server-side for Unified Billing channel add-ons.
 *
 * Accepts both raw BC API shape (`is_listable_from_ui`) and camelCase equivalents
 * so it works directly on both raw API responses and transformed store records.
 */
export function isEligibleBillableChannel(channel: BigCommerceChannelLike): boolean {
  const status = String(channel.status ?? 'active').toLowerCase();
  const type = String(channel.type ?? '').toLowerCase();
  const platform = String(channel.platform ?? '').toLowerCase();
  const listable = channel.is_listable_from_ui ?? channel.isListableFromUi ?? true;

  if (!listable || status !== 'active') {
    return false;
  }

  if (!type && !platform) {
    return true;
  }

  return type.includes('storefront')
    || platform.includes('storefront')
    || platform.includes('bigcommerce');
}

/**
 * Filters a channel list to only those eligible for billable seat allocation.
 * Preserves the original type parameter so typed channel objects are not widened.
 */
export function filterEligibleBillableChannels<T extends BigCommerceChannelLike>(channels: readonly T[]): T[] {
  return channels.filter(isEligibleBillableChannel);
}
