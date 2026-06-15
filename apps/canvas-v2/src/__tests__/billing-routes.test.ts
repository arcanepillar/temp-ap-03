import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';

const trustedOrigin = 'https://canvas-v2.test';

/** Builds the fetch headers required by the embedded-app CSRF guard. */
function jsonHeaders() {
  return {
    'content-type': 'application/json',
    origin: trustedOrigin,
  };
}

/** Creates a billing route test app with Unified Billing disabled. */
function createBillingRouteTestApp() {
  process.env.AUTH_CALLBACK = `${trustedOrigin}/api/auth/callback`;
  process.env.CANVAS_V2_DEV_STORE_HASH = `t${crypto.randomUUID().replaceAll('-', '').slice(0, 9)}`;
  delete process.env.BC_PARTNER_ACCOUNT_UUID;
  delete process.env.BC_UNIFIED_BILLING_TOKEN;
  delete process.env.BC_UNIFIED_BILLING_APP_ID;
  delete process.env.CANVAS_V2_DEV_PLAN_TIER;
  return createApp({ clientDistDir: '/tmp/canvas-v2-billing-tests' });
}

/** Restores optional env vars without converting undefined into a string. */
function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

describe('Canvas V2 billing routes', () => {
  const originalAuthCallback = process.env.AUTH_CALLBACK;
  const originalStoreHash = process.env.CANVAS_V2_DEV_STORE_HASH;
  const originalTier = process.env.CANVAS_V2_DEV_PLAN_TIER;
  const originalPartnerAccountUuid = process.env.BC_PARTNER_ACCOUNT_UUID;
  const originalBillingToken = process.env.BC_UNIFIED_BILLING_TOKEN;
  const originalBillingAppId = process.env.BC_UNIFIED_BILLING_APP_ID;
  const originalWebhookSecret = process.env.BC_BILLING_WEBHOOK_SECRET;

  afterEach(() => {
    restoreEnv('AUTH_CALLBACK', originalAuthCallback);
    restoreEnv('CANVAS_V2_DEV_STORE_HASH', originalStoreHash);
    restoreEnv('BC_PARTNER_ACCOUNT_UUID', originalPartnerAccountUuid);
    restoreEnv('BC_UNIFIED_BILLING_TOKEN', originalBillingToken);
    restoreEnv('BC_UNIFIED_BILLING_APP_ID', originalBillingAppId);
    restoreEnv('BC_BILLING_WEBHOOK_SECRET', originalWebhookSecret);
    restoreEnv('CANVAS_V2_DEV_PLAN_TIER', originalTier);
  });

  it('returns the billing catalog with the current store plan', async () => {
    const app = createBillingRouteTestApp();
    const response = await app.request('/api/billing/catalog');
    const body = await response.json() as {
      currentPlan: { tier: string };
      plans: Array<{ label: string; monthlyCents: number; tier: string }>;
    };

    expect(response.status).toBe(200);
    expect(body.currentPlan.tier).toBe('starter');
    expect(body.plans.map((plan) => plan.tier)).toEqual(['free', 'starter', 'growth', 'pro', 'agency']);
    expect(body.plans.find((plan) => plan.tier === 'growth')).toMatchObject({
      label: 'Growth',
      monthlyCents: 4900,
    });
  });

  it('creates a dev checkout when Unified Billing credentials are not configured', async () => {
    const app = createBillingRouteTestApp();
    const response = await app.request('/api/billing/checkout', {
      body: JSON.stringify({ tier: 'growth' }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const checkout = await response.json() as { checkoutUrl: string; devMode: boolean; tier: string };

    expect(response.status).toBe(200);
    expect(checkout).toMatchObject({
      checkoutUrl: '/billing/dev-checkout/growth',
      devMode: true,
      tier: 'growth',
    });
  });

  it('activates a dev plan and refreshes the quota tier', async () => {
    const app = createBillingRouteTestApp();
    const activateResponse = await app.request('/api/billing/dev-activate', {
      body: JSON.stringify({ tier: 'pro' }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const planResponse = await app.request('/api/plan?channelId=1');
    const plan = await planResponse.json() as { tier: string; targets: Array<{ kind: string; limit: number | null }> };

    expect(activateResponse.status).toBe(200);
    expect(plan.tier).toBe('pro');
    expect(plan.targets.find((target) => target.kind === 'content_page')?.limit).toBeNull();
  });

  it('rejects unknown billing tiers', async () => {
    const app = createBillingRouteTestApp();
    const response = await app.request('/api/billing/checkout', {
      body: JSON.stringify({ tier: 'enterprise' }),
      headers: jsonHeaders(),
      method: 'POST',
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ message: 'Unknown billing plan.' });
  });

  it('reconciles billing webhook payloads into app-local plan state', async () => {
    const app = createBillingRouteTestApp();
    const webhookResponse = await app.request('/api/billing/webhook', {
      body: JSON.stringify({
        subscription: {
          id: 'bc/account/subscription/sub_123',
          product: { productLevel: 'agency' },
          scope: { id: `bc/account/scope/${process.env.CANVAS_V2_DEV_STORE_HASH}` },
          status: 'ACTIVE',
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const catalogResponse = await app.request('/api/billing/catalog');
    const catalog = await catalogResponse.json() as { currentPlan: { tier: string } };

    expect(webhookResponse.status).toBe(200);
    expect(catalog.currentPlan.tier).toBe('agency');
  });

  it('downgrades to free when billing webhook status is not active', async () => {
    const app = createBillingRouteTestApp();
    await app.request('/api/billing/dev-activate', {
      body: JSON.stringify({ tier: 'pro' }),
      headers: jsonHeaders(),
      method: 'POST',
    });

    const webhookResponse = await app.request('/api/billing/webhook', {
      body: JSON.stringify({
        subscription: {
          id: 'bc/account/subscription/sub_123',
          product: { productLevel: 'pro' },
          scope: { id: `bc/account/scope/${process.env.CANVAS_V2_DEV_STORE_HASH}` },
          status: 'CANCELLED',
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const catalogResponse = await app.request('/api/billing/catalog');
    const catalog = await catalogResponse.json() as { currentPlan: { billingStatus: string; tier: string } };

    expect(webhookResponse.status).toBe(200);
    expect(catalog.currentPlan).toMatchObject({ billingStatus: 'cancelled', tier: 'free' });
  });

  it('protects billing webhooks when a shared secret is configured', async () => {
    const app = createBillingRouteTestApp();
    process.env.BC_BILLING_WEBHOOK_SECRET = 'secret_123';

    const denied = await app.request('/api/billing/webhook', {
      body: JSON.stringify({ storeHash: process.env.CANVAS_V2_DEV_STORE_HASH, productLevel: 'growth', status: 'ACTIVE' }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const allowed = await app.request('/api/billing/webhook', {
      body: JSON.stringify({ storeHash: process.env.CANVAS_V2_DEV_STORE_HASH, productLevel: 'growth', status: 'ACTIVE' }),
      headers: {
        ...jsonHeaders(),
        'x-arcane-webhook-secret': 'secret_123',
      },
      method: 'POST',
    });

    expect(denied.status).toBe(403);
    expect(allowed.status).toBe(200);
  });

  it('accepts billing webhooks without browser origin headers', async () => {
    const app = createBillingRouteTestApp();
    const response = await app.request('/api/billing/webhook', {
      body: JSON.stringify({
        productLevel: 'growth',
        status: 'ACTIVE',
        storeHash: process.env.CANVAS_V2_DEV_STORE_HASH,
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });

    expect(response.status).toBe(200);
  });
});
