/**
 * @module server/routes/billing-routes
 * Server-side billing endpoints for Canvas V2. These routes expose catalog
 * data to the shell and keep plan mutations on the server, matching BC embed
 * and entitlement rules used across the monorepo.
 */
import type { Hono } from 'hono';
import {
  createCanvasBillingCheckout,
  listCanvasBillingPlans,
  parseCanvasBillingTier,
  reconcileCanvasBillingPayload,
} from '@/lib/billing';
import { getOrCreateCanvasPlan, updateCanvasPlan } from '@/lib/plans';
import { getSessionFromRequest } from './session';

/** Resolves the app origin used as the return URL for hosted billing checkout. */
function appBaseUrl(request: Request): string {
  const callback = process.env.AUTH_CALLBACK;
  if (callback) return new URL(callback).origin;
  return new URL(request.url).origin;
}

/** Checks the optional shared secret used by local billing webhook tests. */
function hasValidBillingWebhookSecret(request: Request): boolean {
  const expected = process.env.BC_BILLING_WEBHOOK_SECRET;
  if (!expected) return true;
  return request.headers.get('x-arcane-webhook-secret') === expected;
}

/** Registers billing catalog, checkout, and dev activation routes. */
export function registerBillingRoutes(app: Hono) {
  app.get('/api/billing/catalog', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const currentPlan = await getOrCreateCanvasPlan(session.storeHash);

    return context.json({
      currentPlan,
      plans: listCanvasBillingPlans(),
    });
  });

  app.post('/api/billing/checkout', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const body = await context.req.json().catch(() => ({})) as {
      merchantAccountUuid?: string | null;
      tier?: unknown;
    };
    const tier = parseCanvasBillingTier(body.tier);
    if (!tier) return context.json({ message: 'Unknown billing plan.' }, 400);

    try {
      return context.json(await createCanvasBillingCheckout({
        appBaseUrl: appBaseUrl(context.req.raw),
        merchantAccountUuid: body.merchantAccountUuid,
        storeHash: session.storeHash,
        tier,
      }));
    } catch (error) {
      return context.json({ message: error instanceof Error ? error.message : 'Unable to start billing checkout.' }, 400);
    }
  });

  app.post('/api/billing/dev-activate', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const body = await context.req.json().catch(() => ({})) as { tier?: unknown };
    const tier = parseCanvasBillingTier(body.tier);
    if (!tier) return context.json({ message: 'Unknown billing plan.' }, 400);

    return context.json(await updateCanvasPlan({
      billingStatus: 'active',
      storeHash: session.storeHash,
      tier,
    }));
  });

  app.get('/api/billing/return', async (context) => {
    return context.redirect(`/?billing=success&nonce=${encodeURIComponent(context.req.query('nonce') ?? '')}`, 302);
  });

  app.post('/api/billing/webhook', async (context) => {
    if (!hasValidBillingWebhookSecret(context.req.raw)) {
      return context.json({ message: 'Forbidden' }, 403);
    }

    const body = await context.req.json().catch(() => null);
    const reconciliation = reconcileCanvasBillingPayload(body);
    if (!reconciliation) {
      return context.json({ message: 'Unable to reconcile billing payload.' }, 400);
    }

    const plan = await updateCanvasPlan({
      billingStatus: reconciliation.billingStatus,
      storeHash: reconciliation.storeHash,
      subscriptionId: reconciliation.subscriptionId,
      tier: reconciliation.billingStatus === 'active' ? reconciliation.tier : 'free',
    });

    return context.json({ plan, reconciliation });
  });
}
