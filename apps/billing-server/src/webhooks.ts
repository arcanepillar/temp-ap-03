import jwt from "jsonwebtoken";

import type { StateStore } from "./state";
import { RuntimeConfig, SubscriptionRecord } from "./types";

export function createBillingWebhookPayload(
  storeHash: string,
  subscription: SubscriptionRecord | null,
  config: RuntimeConfig,
) {
  const planId =
    subscription?.product.productLevel === "starter"
      ? process.env.BC_PLAN_ID_STARTER
      : subscription?.product.productLevel === "pro"
        ? process.env.BC_PLAN_ID_PRO
        : subscription?.product.productLevel === "plus"
          ? process.env.BC_PLAN_ID_PLUS
          : subscription?.product.productLevel;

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
