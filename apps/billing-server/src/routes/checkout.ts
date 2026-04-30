import { Router } from "express";

import { StateStore } from "../state";
import { CheckoutRecord, RuntimeConfig } from "../types";
import { dispatchWebhookIfConfigured } from "../webhooks";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderCheckoutPage(checkout: CheckoutRecord): string {
  const redirectUrl = escapeHtml(checkout.redirectUrl);
  const subscriptionLabel = checkout.subscriptionId ?? "new subscription on approval";
  const pending = checkout.status === "PENDING";
  // Extract bare UUID for the new BC-style query-param URL format.
  const uuid = checkout.id.split("/").at(-1) ?? checkout.id;
  const actionId = encodeURIComponent(checkout.id); // kept for legacy routes
  const trialCopy = checkout.trialDays
    ? `<div class="line-item"><span>Trial</span><strong>${escapeHtml(String(checkout.trialDays))} days</strong></div>`
    : "";

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Billing Test Checkout</title>
    <style>
      body { font-family: Arial, sans-serif; margin: 0; color: #111827; background: #f3f4f6; }
      header { background: #fff; border-bottom: 1px solid #d1d5db; padding: 18px 32px; }
      main { max-width: 860px; margin: 32px auto; background: #fff; border: 1px solid #d1d5db; }
      h1 { margin: 0; font-size: 20px; }
      h2 { margin: 0 0 12px; font-size: 18px; }
      section { padding: 24px 28px; border-top: 1px solid #e5e7eb; }
      section:first-child { border-top: 0; }
      dl { display: grid; grid-template-columns: 180px 1fr; gap: 8px 12px; margin: 0; }
      dt { font-weight: bold; color: #374151; }
      dd { margin: 0; overflow-wrap: anywhere; }
      .summary { background: #f9fafb; }
      .line-item { display: flex; justify-content: space-between; gap: 24px; padding: 10px 0; border-bottom: 1px solid #e5e7eb; }
      .total { font-size: 20px; }
      .actions { display: flex; gap: 12px; }
      button { padding: 10px 16px; border: 1px solid #111827; background: #111827; color: #fff; cursor: pointer; }
      .secondary { background: #fff; color: #111827; }
      .note { margin: 0; color: #6b7280; }
      code { font-size: 12px; }
    </style>
  </head>
  <body>
    <header><h1>BigCommerce Checkout</h1></header>
    <main>
      <section>
        <h2>${escapeHtml(checkout.description)}</h2>
        <p class="note">Complete this app subscription checkout for store ${escapeHtml(checkout.scopeId)}.</p>
      </section>
      <section class="summary">
        <div class="line-item"><span>Plan</span><strong>${escapeHtml(checkout.productLevel)}</strong></div>
        <div class="line-item"><span>Billing interval</span><strong>${escapeHtml(checkout.billingInterval)}</strong></div>
        ${trialCopy}
        <div class="line-item total"><span>Total</span><strong>${escapeHtml(checkout.currencyCode)} ${escapeHtml(checkout.priceValue)}</strong></div>
      </section>
      <section>
        <dl>
          <dt>Checkout ID</dt><dd><code>${escapeHtml(checkout.id)}</code></dd>
          <dt>Status</dt><dd>${escapeHtml(checkout.status)}</dd>
          <dt>Account ID</dt><dd><code>${escapeHtml(checkout.accountId)}</code></dd>
          <dt>Product</dt><dd>${escapeHtml(checkout.productId)} / ${escapeHtml(checkout.productLevel)}</dd>
          <dt>Subscription</dt><dd><code>${escapeHtml(subscriptionLabel)}</code></dd>
          <dt>Redirect URL</dt><dd>${redirectUrl}</dd>
        </dl>
      </section>
      <section>${
        pending
          ? `<div class="actions">
      <form method="post" action="/checkout/approve?checkoutId=${escapeHtml(uuid)}">
        <button type="submit">Approve</button>
      </form>
      <form method="post" action="/checkout/abandon?checkoutId=${escapeHtml(uuid)}">
        <button type="submit" class="secondary">Abandon</button>
      </form>
    </div>`
          : `<p class="note">This checkout is already ${escapeHtml(checkout.status.toLowerCase())}. Following the redirect target will take you back to the app.</p>`
      }</section>
    </main>
  </body>
</html>`;
}

function renderErrorPage(message: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Checkout Error</title>
  </head>
  <body>
    <h1>Checkout Error</h1>
    <p>${escapeHtml(message)}</p>
  </body>
</html>`;
}

/**
 * Resolve a checkout ID from the request.
 *
 * The real BC checkout URL uses a bare UUID as the `checkoutId` query param:
 *   /checkout?checkoutId={UUID}
 *
 * We reconstruct the full namespaced ID: bc/account/checkout/{UUID}.
 * Also accepts the old path-param style (/checkout/:id) for backward compat.
 */
function resolveCheckoutId(req: import("express").Request): string | null {
  // New format: ?checkoutId={UUID-only}
  const uuidParam = Array.isArray(req.query.checkoutId)
    ? req.query.checkoutId[0]
    : req.query.checkoutId;
  if (typeof uuidParam === "string" && uuidParam) {
    const uuid = uuidParam.startsWith("bc/account/checkout/")
      ? uuidParam
      : `bc/account/checkout/${uuidParam}`;
    return uuid;
  }

  // Legacy path-param format: /:checkoutId (already the full ID, possibly encoded)
  const rawPathParam = req.params.checkoutId;
  const pathParam = Array.isArray(rawPathParam) ? rawPathParam[0] : rawPathParam;
  if (typeof pathParam === "string" && pathParam) {
    return pathParam.startsWith("bc/account/checkout/")
      ? pathParam
      : `bc/account/checkout/${pathParam}`;
  }

  return null;
}

export function createCheckoutRouter(
  store: StateStore,
  config: RuntimeConfig,
): Router {
  const router = Router();

  // New BC-style URL: GET /checkout?checkoutId={UUID}
  router.get("/", async (req, res) => {
    const checkoutId = resolveCheckoutId(req);
    if (!checkoutId) {
      return res.status(400).send(renderErrorPage("Missing checkoutId"));
    }

    const checkout = await store.getCheckoutById(checkoutId);
    if (!checkout) {
      return res.status(404).send(renderErrorPage("Checkout not found"));
    }

    return res.type("html").send(renderCheckoutPage(checkout));
  });

  // Legacy path-param URL: GET /checkout/:checkoutId (backward compat)
  router.get("/:checkoutId", async (req, res) => {
    const checkout = await store.getCheckoutById(resolveCheckoutId(req)!);
    if (!checkout) {
      return res.status(404).send(renderErrorPage("Checkout not found"));
    }

    return res.type("html").send(renderCheckoutPage(checkout));
  });

  // Approve: POST /checkout/approve?checkoutId={UUID}
  router.post("/approve", async (req, res) => {
    const checkoutId = resolveCheckoutId(req);
    if (!checkoutId) {
      return res.status(400).send(renderErrorPage("Missing checkoutId"));
    }

    const checkout = await store.getCheckoutById(checkoutId);
    if (!checkout) {
      return res.status(404).send(renderErrorPage("Checkout not found"));
    }

    if (checkout.status === "PENDING") {
      try {
        const result = await store.approveCheckout(checkout.id, config.defaultPeriodDays);
        if (result?.subscription) {
          void dispatchWebhookIfConfigured(store, config, result.subscription);
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unable to approve checkout";
        return res.status(400).send(renderErrorPage(message));
      }
    }

    return res.redirect(checkout.redirectUrl);
  });

  // Abandon: POST /checkout/abandon?checkoutId={UUID}
  router.post("/abandon", async (req, res) => {
    const checkoutId = resolveCheckoutId(req);
    if (!checkoutId) {
      return res.status(400).send(renderErrorPage("Missing checkoutId"));
    }

    const checkout = await store.getCheckoutById(checkoutId);
    if (!checkout) {
      return res.status(404).send(renderErrorPage("Checkout not found"));
    }

    if (checkout.status === "PENDING") {
      await store.abandonCheckout(checkout.id);
    }

    return res.redirect(checkout.redirectUrl);
  });

  // Legacy path-param approve/abandon (backward compat)
  router.post("/:checkoutId/approve", async (req, res) => {
    const checkout = await store.getCheckoutById(resolveCheckoutId(req)!);
    if (!checkout) {
      return res.status(404).send(renderErrorPage("Checkout not found"));
    }

    if (checkout.status === "PENDING") {
      try {
        const result = await store.approveCheckout(checkout.id, config.defaultPeriodDays);
        if (result?.subscription) {
          void dispatchWebhookIfConfigured(store, config, result.subscription);
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unable to approve checkout";
        return res.status(400).send(renderErrorPage(message));
      }
    }

    return res.redirect(checkout.redirectUrl);
  });

  router.post("/:checkoutId/abandon", async (req, res) => {
    const checkout = await store.getCheckoutById(resolveCheckoutId(req)!);
    if (!checkout) {
      return res.status(404).send(renderErrorPage("Checkout not found"));
    }

    if (checkout.status === "PENDING") {
      await store.abandonCheckout(checkout.id);
    }

    return res.redirect(checkout.redirectUrl);
  });

  return router;
}
