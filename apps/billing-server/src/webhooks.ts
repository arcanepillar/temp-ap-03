/**
 * Webhook dispatch utilities for the billing test server.
 *
 * The real BC Unified Billing platform delivers billing lifecycle events
 * (subscription activated, cancelled, trial ended, etc.) to app webhook
 * endpoints as JWT-signed POST requests. This module replicates that
 * behaviour so that the `duplicator` and `widgets` apps can be tested
 * end-to-end without a live BC environment.
 *
 * The JWT is signed with `WEBHOOK_SIGNING_SECRET` (which mirrors the app's
 * `CLIENT_SECRET` in production). Apps verify the JWT before processing
 * the payload, so the signing secret must match on both sides.
 */
import jwt from "jsonwebtoken";

import type { StateStore } from "./state";
import { RuntimeConfig, SubscriptionRecord } from "./types";

/**
 * Builds the billing webhook payload and optionally signs it as a JWT.
 *
 * The payload shape mirrors the real BC billing webhook body:
 * `{ store_hash, data: { subscription: { id, status, plan_id, ... } } }`.
 *
 * The `plan_id` field is resolved via an optional environment variable
 * `BC_PLAN_ID_{LEVEL}` so that tests can override the plan ID without
 * changing the database — this is useful when testing against a real BC
 * sandbox that uses different plan IDs than the local test data.
 *
 * Returns `signedPayloadJwt: null` when the signing secret is absent.
 * Callers that require a signed payload must check before dispatching.
 */
export function createBillingWebhookPayload(
  storeHash: string,
  subscription: SubscriptionRecord | null,
  config: RuntimeConfig,
) {
  const productLevel = subscription?.product.productLevel;
  const envPlanIdKey = productLevel
    ? `BC_PLAN_ID_${productLevel.split(":")[0]?.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`
    : null;
  const planId = envPlanIdKey
    ? process.env[envPlanIdKey] ?? productLevel
    : productLevel;

  const payload = {
    store_hash: storeHash,
    data: {
      subscription: subscription
        ? {
            id: subscription.id,
            status: subscription.status,
            plan_id: planId ?? subscription.product.productLevel,
            current_period_end: subscription.currentPeriodEnd,
            trial_ends_at: subscription.trialEndsAt ?? null,
            channel_count: 1,
          }
        : null,
    },
  };

  if (!config.webhookSigningSecret) {
    return { payload, signedPayloadJwt: null };
  }

  return {
    payload,
    signedPayloadJwt: jwt.sign(payload, config.webhookSigningSecret),
  };
}

/**
 * Creates a delivery record in the DB and immediately attempts to POST the
 * signed webhook payload to `WEBHOOK_TARGET_URL`.
 *
 * Silently no-ops when `webhookTargetUrl` or `webhookSigningSecret` are not
 * configured — this lets the server run in a minimal "no-webhooks" mode
 * during early development. Errors are caught and logged rather than thrown
 * so that a failed webhook dispatch never causes the triggering operation
 * (e.g. checkout approval) to fail.
 *
 * The delivery record persisted here is also used by the retry worker in
 * `server.ts` to re-attempt failed deliveries on an exponential backoff
 * schedule.
 */
export async function dispatchWebhookIfConfigured(
  store: StateStore,
  config: RuntimeConfig,
  subscription: SubscriptionRecord,
): Promise<void> {
  if (!config.webhookTargetUrl) return;

  const { payload, signedPayloadJwt } = createBillingWebhookPayload(
    subscription.scopeId,
    subscription,
    config,
  );

  if (!signedPayloadJwt) {
    console.warn("[webhook] WEBHOOK_SIGNING_SECRET not configured — skipping dispatch");
    return;
  }

  try {
    const delivery = await store.createWebhookDelivery({
      subscriptionId: subscription.id,
      storeHash: subscription.scopeId,
      targetUrl: config.webhookTargetUrl,
      payload,
      signedPayload: signedPayloadJwt,
    });
    const result = await sendBillingWebhook(delivery.targetUrl, signedPayloadJwt);
    await store.markWebhookDeliveryAttempt(delivery.id, result.response);
    await store.recordWebhookResult(payload, result.response, subscription.id);
  } catch (error) {
    console.error("[webhook] Dispatch failed:", error instanceof Error ? error.message : error);
  }
}

/**
 * Performs the raw HTTP POST to a webhook target URL.
 *
 * The body is `{ signed_payload_jwt }` — the same envelope that BC uses in
 * production. Apps must decode and verify the JWT to get the event payload.
 *
 * Always resolves (never rejects); the caller is responsible for checking
 * `response.ok` and recording the result via `markWebhookDeliveryAttempt`.
 */
export async function sendBillingWebhook(
  targetUrl: string,
  signedPayloadJwt: string,
) {
  const response = await fetch(targetUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      signed_payload_jwt: signedPayloadJwt,
    }),
  });
  const body = await response.text();

  return {
    request: {
      url: targetUrl,
      signed_payload_jwt: signedPayloadJwt,
    },
    response: {
      statusCode: response.status,
      ok: response.ok,
      responseBody: body,
    },
  };
}
