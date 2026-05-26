/**
 * Admin route handlers for the BigCommerce Unified Billing test server.
 *
 * Exposes two surfaces:
 * 1. **Dashboard** — `GET /admin/dashboard` renders an HTML page showing all
 *    checkouts, subscriptions, webhook deliveries, and audit events. Each row
 *    has action buttons to drive lifecycle transitions manually (approve,
 *    abandon, expire, set status, send webhook, etc.).
 * 2. **API** — The remaining routes (`/admin/state`, `/admin/reset`,
 *    `/admin/subscriptions/seed`, etc.) accept JSON and are used by automated
 *    tests that need to manipulate server state programmatically without going
 *    through the GraphQL endpoint.
 *
 * None of these routes require authentication — the admin surface is
 * intentionally open because this server only runs locally and never in
 * production.
 */
import { Router } from "express";

import { StateStore } from "../state";
import { CancelMode, RuntimeConfig, SeedSubscriptionInput, SubscriptionStatus } from "../types";
import { createBillingWebhookPayload, dispatchWebhookIfConfigured, sendBillingWebhook } from "../webhooks";

/** Type guard: returns true when `value` is a non-null, non-array object. */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates and narrows the request body for the seed-subscription endpoint.
 * Returns null when required fields are missing or have wrong types so the
 * route can respond with a 400 rather than storing corrupt data.
 */
function parseSeedSubscriptionInput(value: unknown): SeedSubscriptionInput | null {
  if (!isObject(value)) {
    return null;
  }

  if (
    typeof value.accountId !== "string" ||
    typeof value.scopeId !== "string" ||
    typeof value.productLevel !== "string" ||
    typeof value.price !== "number" ||
    typeof value.currencyCode !== "string" ||
    typeof value.billingInterval !== "string"
  ) {
    return null;
  }

  if (
    value.currentPeriodEnd !== undefined &&
    typeof value.currentPeriodEnd !== "string"
  ) {
    return null;
  }

  if (value.status !== undefined && !isSubscriptionStatus(value.status)) {
    return null;
  }

  if (value.trialEndsAt !== undefined && typeof value.trialEndsAt !== "string") {
    return null;
  }

  return value as unknown as SeedSubscriptionInput;
}

/** Type guard for the two supported cancel modes. */
function isCancelMode(value: unknown): value is CancelMode {
  return value === "immediate" || value === "period_end";
}

/** Type guard for the five valid subscription status values. */
function isSubscriptionStatus(value: unknown): value is SubscriptionStatus {
  return (
    value === "ACTIVE" ||
    value === "CANCELLED" ||
    value === "PAST_DUE" ||
    value === "SUSPENDED" ||
    value === "TRIALING"
  );
}

/**
 * Escapes a value for safe inclusion in HTML attribute values and text nodes.
 * Accepts `unknown` so it can be called directly on raw DB values without
 * intermediate casts.
 */
function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Pretty-prints a JSON value and HTML-escapes it for rendering in a `<pre>` block. */
function formatJson(value: unknown): string {
  return escapeHtml(JSON.stringify(value ?? null, null, 2));
}

/**
 * Renders a small HTML form whose submit triggers a POST to `action`.
 * Using a form rather than a link ensures the action is a state-mutating POST,
 * which matches the route handler expectations and prevents browser prefetch.
 */
function renderActionButton(
  action: string,
  label: string,
  options?: { danger?: boolean },
) {
  return `<form method="post" action="${escapeHtml(action)}">
    <button${options?.danger ? ' class="danger"' : ""} type="submit">${escapeHtml(label)}</button>
  </form>`;
}

/**
 * URL-encodes an ID for safe interpolation into a path segment.
 * BC IDs contain `/` characters (`bc/account/checkout/…`) which would be
 * misinterpreted as path separators without encoding.
 */
function pathId(value: string): string {
  return encodeURIComponent(value);
}

/**
 * Renders the full admin dashboard HTML page.
 *
 * All user-controlled values are passed through `escapeHtml` before
 * interpolation to prevent XSS — even though this is a local dev tool, it's
 * good practice given that payloads often contain developer-supplied strings.
 *
 * The dashboard is intentionally self-contained (inline CSS, no external
 * dependencies) so it works without a network connection and can't break due
 * to CDN unavailability during local development.
 */
function renderDashboard(
  state: Awaited<ReturnType<StateStore["getDashboardState"]>>,
  config: RuntimeConfig,
) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Billing Test Dashboard</title>
    <style>
      :root { color-scheme: light; --border: #d1d5db; --muted: #6b7280; --bg: #f9fafb; }
      body { margin: 0; font-family: Arial, sans-serif; color: #111827; background: #fff; }
      header { padding: 20px 28px; border-bottom: 1px solid var(--border); background: var(--bg); }
      h1 { margin: 0 0 4px; font-size: 22px; }
      h2 { margin: 28px 0 12px; font-size: 18px; }
      main { padding: 0 28px 40px; }
      table { border-collapse: collapse; width: 100%; font-size: 13px; }
      th, td { border: 1px solid var(--border); padding: 8px; text-align: left; vertical-align: top; }
      th { background: var(--bg); }
      code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
      details { max-width: 460px; }
      summary { cursor: pointer; color: #1f2937; }
      pre { max-height: 300px; overflow: auto; white-space: pre-wrap; background: #111827; color: #f9fafb; padding: 12px; border-radius: 6px; }
      .muted { color: var(--muted); }
      .actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      button, select { border: 1px solid #374151; background: #fff; padding: 6px 8px; cursor: pointer; font-size: 12px; }
      button.danger { border-color: #b91c1c; color: #b91c1c; }
      .top-actions { margin-top: 12px; display: flex; gap: 8px; }
      .status-PENDING, .status-ACTIVE, .status-TRIALING { font-weight: bold; color: #047857; }
      .status-COMPLETE, .status-COMPLETED { font-weight: bold; color: #1d4ed8; }
      .status-ABANDONED, .status-CANCELLED, .status-EXPIRED { font-weight: bold; color: #b91c1c; }
      .status-PAST_DUE, .status-SUSPENDED { font-weight: bold; color: #b45309; }
    </style>
  </head>
  <body>
    <header>
      <h1>Billing Test Dashboard</h1>
      <div class="muted">${escapeHtml(config.baseUrl)} · webhook ${escapeHtml(config.webhookTargetUrl ?? "(not configured)")} ${config.webhookSigningSecret ? "· signed" : "· unsigned"}</div>
      <div class="top-actions">
        <form method="post" action="/admin/cancel-mode">
          <label style="font-size:13px">Cancel mode:</label>
          <select name="mode">
            <option value="period_end"${config.getCancelMode() === "period_end" ? " selected" : ""}>period_end</option>
            <option value="immediate"${config.getCancelMode() === "immediate" ? " selected" : ""}>immediate</option>
          </select>
          <button type="submit">Set</button>
        </form>
        ${renderActionButton("/admin/reset", "Reset all", { danger: true })}
      </div>
    </header>
    <main>
      <h2>Checkouts</h2>
      <table>
        <thead>
          <tr>
            <th>ID</th><th>Status</th><th>Store</th><th>Account</th><th>Plan</th><th>Price</th><th>Subscription</th><th>Times</th><th>Payloads</th><th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${state.checkouts.map((checkout) => `
            <tr>
              <td><code>${escapeHtml(checkout.id)}</code></td>
              <td class="status-${escapeHtml(checkout.status)}">${escapeHtml(checkout.status)}</td>
              <td>${escapeHtml(checkout.scopeId)}</td>
              <td><code>${escapeHtml(checkout.accountId)}</code></td>
              <td>${escapeHtml(checkout.productLevel)}</td>
              <td>${escapeHtml(checkout.currencyCode)} ${escapeHtml(checkout.priceValue)}</td>
              <td><code>${escapeHtml(checkout.subscriptionId ?? "")}</code></td>
              <td>
                <div>${escapeHtml(checkout.createdAt)}</div>
                <div class="muted">updated ${escapeHtml(checkout.updatedAt)}</div>
                <div class="muted">expires ${escapeHtml(checkout.expiresAt ?? "")}</div>
              </td>
              <td>
                <details><summary>request</summary><pre>${formatJson(checkout.requestJson)}</pre></details>
                <details><summary>response</summary><pre>${formatJson(checkout.responseJson)}</pre></details>
                <details><summary>completion</summary><pre>${formatJson(checkout.completionJson)}</pre></details>
              </td>
              <td><div class="actions">
                ${checkout.status === "PENDING" ? renderActionButton(`/admin/checkouts/${pathId(checkout.id)}/approve`, "Approve") : ""}
                ${checkout.status === "PENDING" ? renderActionButton(`/admin/checkouts/${pathId(checkout.id)}/abandon`, "Abandon") : ""}
                ${checkout.status === "PENDING" ? renderActionButton(`/admin/checkouts/${pathId(checkout.id)}/expire`, "Expire") : ""}
              </div></td>
            </tr>
          `).join("") || '<tr><td colspan="10" class="muted">No checkouts yet.</td></tr>'}
        </tbody>
      </table>

      <h2>Subscriptions</h2>
      <table>
        <thead>
          <tr>
            <th>ID</th><th>Status</th><th>Store</th><th>Account</th><th>Plan</th><th>Price</th><th>Dates</th><th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${state.subscriptions.map((subscription) => `
            <tr>
              <td><code>${escapeHtml(subscription.id)}</code></td>
              <td class="status-${escapeHtml(subscription.status)}">${escapeHtml(subscription.status)}</td>
              <td>${escapeHtml(subscription.scopeId)}</td>
              <td><code>${escapeHtml(subscription.accountId)}</code></td>
              <td>${escapeHtml(subscription.product.productLevel)}</td>
              <td>${escapeHtml(subscription.pricePerInterval.currencyCode)} ${escapeHtml(subscription.pricePerInterval.value)}</td>
              <td>
                <div>period ${escapeHtml(subscription.currentPeriodEnd)}</div>
                <div class="muted">cancel ${escapeHtml(subscription.cancelledAt ?? "")}</div>
                <div class="muted">trial ${escapeHtml(subscription.trialEndsAt ?? "")}</div>
              </td>
              <td><div class="actions">
                <form method="post" action="/admin/subscriptions/${pathId(subscription.id)}/status">
                  <select name="status">
                    ${["ACTIVE", "TRIALING", "PAST_DUE", "SUSPENDED", "CANCELLED"].map((status) => `
                      <option value="${status}"${subscription.status === status ? " selected" : ""}>${status}</option>
                    `).join("")}
                  </select>
                  <button type="submit">Set</button>
                </form>
                <form method="post" action="/admin/subscriptions/${pathId(subscription.id)}/dates" style="display:flex;gap:4px;flex-wrap:wrap;align-items:center">
                  <input type="datetime-local" name="currentPeriodEnd" value="${escapeHtml((subscription.currentPeriodEnd ?? "").slice(0, 16))}" style="font-size:11px;padding:4px" title="currentPeriodEnd" />
                  <input type="datetime-local" name="trialEndsAt" value="${escapeHtml((subscription.trialEndsAt ?? "").slice(0, 16))}" style="font-size:11px;padding:4px" title="trialEndsAt" />
                  <input type="datetime-local" name="cancelledAt" value="${escapeHtml((subscription.cancelledAt ?? "").slice(0, 16))}" style="font-size:11px;padding:4px" title="cancelledAt" />
                  <button type="submit">Dates</button>
                  <button type="submit" name="currentPeriodEnd" value="${escapeHtml(new Date().toISOString().slice(0, 16))}" title="Set currentPeriodEnd to now">Period→now</button>
                </form>
                ${renderActionButton(`/admin/subscriptions/${pathId(subscription.id)}/webhook`, "Send webhook")}
              </div></td>
            </tr>
          `).join("") || '<tr><td colspan="8" class="muted">No subscriptions yet.</td></tr>'}
        </tbody>
      </table>

      <h2>Webhook Deliveries</h2>
      <table>
        <thead><tr><th>ID</th><th>Status</th><th>Attempts</th><th>Store</th><th>Subscription</th><th>Next Attempt</th><th>Last Response</th><th>Payload</th></tr></thead>
        <tbody>
          ${state.webhookDeliveries.map((delivery) => `
            <tr>
              <td>${escapeHtml(delivery.id)}</td>
              <td>${escapeHtml(delivery.status)}</td>
              <td>${escapeHtml(delivery.attempts)}</td>
              <td>${escapeHtml(delivery.storeHash)}</td>
              <td><code>${escapeHtml(delivery.subscriptionId ?? "")}</code></td>
              <td>${escapeHtml(delivery.nextAttemptAt)}</td>
              <td>
                <div>${escapeHtml(delivery.lastStatusCode ?? "")}</div>
                <div class="muted">${escapeHtml(delivery.lastResponse ?? "")}</div>
              </td>
              <td><details><summary>payload</summary><pre>${formatJson(delivery.payloadJson)}</pre></details></td>
            </tr>
          `).join("") || '<tr><td colspan="8" class="muted">No webhook deliveries yet.</td></tr>'}
        </tbody>
      </table>

      <h2>Events</h2>
      <table>
        <thead><tr><th>Time</th><th>Type</th><th>Checkout</th><th>Subscription</th><th>Payload</th><th>Response</th></tr></thead>
        <tbody>
          ${state.events.map((event) => `
            <tr>
              <td>${escapeHtml(event.createdAt)}</td>
              <td>${escapeHtml(event.type)}</td>
              <td><code>${escapeHtml(event.checkoutId ?? "")}</code></td>
              <td><code>${escapeHtml(event.subscriptionId ?? "")}</code></td>
              <td><details><summary>payload</summary><pre>${formatJson(event.payloadJson)}</pre></details></td>
              <td><details><summary>response</summary><pre>${formatJson(event.responseJson)}</pre></details></td>
            </tr>
          `).join("") || '<tr><td colspan="6" class="muted">No events yet.</td></tr>'}
        </tbody>
      </table>
    </main>
  </body>
</html>`;
}

/**
 * Creates and returns the Express Router for all `/admin/*` routes.
 *
 * Route summary:
 * - `GET  /admin/dashboard`                          — HTML dashboard
 * - `GET  /admin/state`                              — JSON state dump
 * - `POST /admin/reset`                              — wipe all data
 * - `POST /admin/subscriptions/seed`                 — inject a subscription
 * - `POST /admin/checkouts/:checkoutId/approve`      — approve a checkout
 * - `POST /admin/checkouts/:checkoutId/abandon`      — abandon a checkout
 * - `POST /admin/checkouts/:checkoutId/expire`       — expire a checkout
 * - `POST /admin/subscriptions/:subscriptionId/status`    — force-set status
 * - `POST /admin/subscriptions/:subscriptionId/webhook`   — manually send webhook
 * - `POST /admin/subscriptions/:subscriptionId/dates`     — edit lifecycle dates
 * - `POST /admin/cancel-mode`                        — toggle cancel mode
 */
export function createAdminRouter(
  store: StateStore,
  config: RuntimeConfig,
): Router {
  const router = Router();

  router.get("/dashboard", async (_req, res) => {
    const state = await store.getDashboardState();
    res.type("html").send(renderDashboard(state, config));
  });

  router.get("/state", async (_req, res) => {
    res.json(await store.getState());
  });

  router.post("/reset", async (_req, res) => {
    const state = await store.reset();
    if (_req.get("accept")?.includes("text/html")) {
      return res.redirect("/admin/dashboard");
    }
    return res.json(state);
  });

  router.post("/subscriptions/seed", async (req, res) => {
    const input = parseSeedSubscriptionInput(req.body);
    if (!input) {
      return res.status(400).json({
        error: "Invalid seed payload",
      });
    }

    const subscription = await store.seedSubscription(
      input,
      config.applicationId,
      config.defaultPeriodDays,
    );

    return res.status(201).json({
      subscription,
    });
  });

  router.post("/checkouts/:checkoutId/approve", async (req, res) => {
    const result = await store.approveCheckout(req.params.checkoutId, config.defaultPeriodDays);
    if (result?.subscription) {
      void dispatchWebhookIfConfigured(store, config, result.subscription);
    }
    return res.redirect("/admin/dashboard");
  });

  router.post("/checkouts/:checkoutId/abandon", async (req, res) => {
    await store.abandonCheckout(req.params.checkoutId);
    return res.redirect("/admin/dashboard");
  });

  router.post("/checkouts/:checkoutId/expire", async (req, res) => {
    await store.expireCheckout(req.params.checkoutId);
    return res.redirect("/admin/dashboard");
  });

  router.post("/subscriptions/:subscriptionId/status", async (req, res) => {
    const status = isObject(req.body) ? req.body.status : undefined;
    if (!isSubscriptionStatus(status)) {
      return res.status(400).json({ error: "Invalid subscription status" });
    }

    const updated = await store.updateSubscriptionStatus(req.params.subscriptionId, status);
    if (updated) {
      void dispatchWebhookIfConfigured(store, config, updated);
    }
    return res.redirect("/admin/dashboard");
  });

  router.post("/subscriptions/:subscriptionId/webhook", async (req, res) => {
    const subscription = await store.getSubscriptionById(req.params.subscriptionId);
    if (!subscription) {
      return res.status(404).json({ error: "Subscription not found" });
    }

    if (!config.webhookTargetUrl) {
      return res.status(400).json({ error: "WEBHOOK_TARGET_URL is not configured" });
    }

    const { payload, signedPayloadJwt } = createBillingWebhookPayload(
      subscription.scopeId,
      subscription,
      config,
    );
    if (!signedPayloadJwt) {
      return res.status(400).json({ error: "WEBHOOK_SIGNING_SECRET is not configured" });
    }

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
    return res.redirect("/admin/dashboard");
  });

  router.post("/subscriptions/:subscriptionId/dates", async (req, res) => {
    const { subscriptionId } = req.params;
    const body = isObject(req.body) ? req.body : {};

    await store.updateSubscriptionDates(subscriptionId, {
      currentPeriodEnd: typeof body.currentPeriodEnd === "string" && body.currentPeriodEnd ? body.currentPeriodEnd : undefined,
      trialEndsAt: typeof body.trialEndsAt === "string" ? body.trialEndsAt : undefined,
      cancelledAt: typeof body.cancelledAt === "string" ? body.cancelledAt : undefined,
    });
    return res.redirect("/admin/dashboard");
  });

  router.post("/cancel-mode", (req, res) => {
    const mode = isObject(req.body) ? req.body.mode : undefined;
    if (!isCancelMode(mode)) {
      return res.status(400).json({
        error: "mode must be immediate or period_end",
      });
    }

    config.setCancelMode(mode);
    return res.json({
      mode: config.getCancelMode(),
    });
  });

  return router;
}
