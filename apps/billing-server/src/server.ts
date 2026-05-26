/**
 * Express application entry point for the BigCommerce Unified Billing test server.
 *
 * This server mimics the real BC Unified Billing GraphQL API so that the
 * `duplicator` and `widgets` apps can exercise billing flows (checkout creation,
 * subscription management, cancellation, webhooks) locally without a live BC
 * sandbox account.
 *
 * Three background workers run on a 60-second interval:
 * - Webhook retry worker: re-delivers failed webhook payloads with exponential backoff.
 * - Lifecycle worker: processes trial expiry, deferred cancellations, and period renewals.
 *
 * Set `BC_UNIFIED_BILLING_API_URL=http://localhost:4010` in the consuming app to
 * redirect all billing API calls here.
 */
import path from "node:path";

import dotenv from "dotenv";
import express from "express";

import { createGraphqlRouter } from "./graphql";
import { StateStore } from "./state";
import { createAdminRouter } from "./routes/admin";
import { createCheckoutRouter } from "./routes/checkout";
import { CancelMode, RuntimeConfig } from "./types";
import { dispatchWebhookIfConfigured, sendBillingWebhook } from "./webhooks";

dotenv.config();

/** Reads a string env var, trimming whitespace and falling back to a default. */
function getStringEnv(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

/**
 * Reads a positive integer env var, falling back to a default when the
 * variable is absent, non-numeric, or non-positive.
 */
function getNumberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }

  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Reads the CANCEL_MODE env var, defaulting to `period_end` if absent or unrecognized. */
function getCancelModeEnv(): CancelMode {
  return process.env.CANCEL_MODE === "immediate" ? "immediate" : "period_end";
}

/**
 * Starts a background interval that retries pending and failed webhook
 * deliveries using exponential backoff.
 *
 * The retry schedule is managed by `markWebhookDeliveryAttempt`, which sets
 * `nextAttemptAt` based on the attempt count. This worker simply checks for
 * any deliveries whose `nextAttemptAt` has arrived and processes them.
 * Errors per delivery are caught individually so a single bad target URL
 * cannot stall the whole retry queue.
 *
 * @returns The interval handle; clear it on graceful shutdown.
 */
function startWebhookRetryWorker(store: StateStore): NodeJS.Timeout {
  return setInterval(async () => {
    const due = await store.listDueWebhookDeliveries().catch((error) => {
      console.error("Unable to list due webhook deliveries", error);
      return [];
    });

    for (const delivery of due) {
      try {
        const result = await sendBillingWebhook(
          delivery.targetUrl,
          delivery.signedPayload,
        );
        await store.markWebhookDeliveryAttempt(delivery.id, result.response);
        await store.recordWebhookResult(
          delivery.payloadJson,
          result.response,
          delivery.subscriptionId ?? undefined,
        );
      } catch (error) {
        await store.markWebhookDeliveryAttempt(delivery.id, {
          ok: false,
          statusCode: 0,
          responseBody: error instanceof Error ? error.message : "Webhook delivery failed",
        });
      }
    }
  }, 60_000);
}

/**
 * Starts a background interval that processes time-based subscription lifecycle
 * transitions: trial expiry (TRIALING → ACTIVE), deferred cancellations
 * (cancelledAt reached → CANCELLED), and period renewals (currentPeriodEnd
 * reached → advance currentPeriodEnd).
 *
 * After processing, a billing webhook is dispatched for each affected
 * subscription so that the consuming app receives the same event-driven
 * notification it would get from the real BC platform.
 *
 * @returns The interval handle; clear it on graceful shutdown.
 */
function startLifecycleWorker(store: StateStore, config: RuntimeConfig): NodeJS.Timeout {
  return setInterval(async () => {
    const changed = await store.processLifecycle().catch((error) => {
      console.error("Lifecycle worker error:", error);
      return [];
    });

    for (const subscription of changed) {
      await dispatchWebhookIfConfigured(store, config, subscription).catch((error) => {
        console.error("Lifecycle webhook dispatch failed:", error);
      });
    }
  }, 60_000);
}

/**
 * Bootstraps the Express server: resolves config from env, initialises the
 * Postgres-backed state store, registers all route handlers, starts the
 * background workers, and binds to the configured port.
 *
 * SIGINT/SIGTERM both trigger a graceful shutdown that stops the workers,
 * closes the HTTP server, and releases the DB pool before exiting.
 */
async function start(): Promise<void> {
  const port = getNumberEnv("PORT", 4010);
  const stateFile = path.resolve(
    process.cwd(),
    getStringEnv("STATE_FILE", "./data/state.json"),
  );

  // cancelMode is mutable at runtime via POST /admin/cancel-mode, so it is
  // kept in a local variable and accessed through the getCancelMode/setCancelMode
  // closures on RuntimeConfig rather than being frozen into the config object.
  let cancelMode = getCancelModeEnv();

  const config: RuntimeConfig = {
    port,
    partnerAccountUuid: getStringEnv("PARTNER_ACCOUNT_UUID", "test-partner"),
    accountApiToken: getStringEnv("ACCOUNT_API_TOKEN", "test-token"),
    applicationId: getStringEnv("APPLICATION_ID", "test-app"),
    stateFile,
    databaseUrl: process.env.DATABASE_URL,
    defaultPeriodDays: getNumberEnv("DEFAULT_PERIOD_DAYS", 30),
    // PUBLIC_URL overrides the default localhost base so that checkoutUrl values
    // in responses point at the correct public origin (e.g. a Cloudflare tunnel).
    baseUrl: getStringEnv("PUBLIC_URL", `http://localhost:${port}`),
    webhookTargetUrl: process.env.WEBHOOK_TARGET_URL,
    // Accept CLIENT_SECRET as a fallback so that copying a .env from a BC app
    // directory (which uses CLIENT_SECRET) works without renaming variables.
    webhookSigningSecret: process.env.WEBHOOK_SIGNING_SECRET ?? process.env.CLIENT_SECRET,
    trialRepeatPolicy: process.env.TRIAL_REPEAT_POLICY === "allow" ? "allow" : "block",
    getCancelMode: () => cancelMode,
    setCancelMode: (mode: CancelMode) => {
      cancelMode = mode;
    },
  };

  const store = new StateStore(config.databaseUrl ?? "");
  await store.init();
  const webhookRetryWorker = startWebhookRetryWorker(store);
  const lifecycleWorker = startLifecycleWorker(store, config);

  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.get("/healthz", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/", (_req, res) => {
    res.redirect("/admin/dashboard");
  });

  app.use(createGraphqlRouter(store, config));
  app.use("/admin", createAdminRouter(store, config));
  app.use("/checkout", createCheckoutRouter(store, config));

  app.use((_req, res) => {
    res.status(404).json({
      error: "Not found",
    });
  });

  const server = app.listen(port, () => {
    console.log(
      `bc-unified-billing-test-server listening on ${config.baseUrl} using ${config.stateFile}`,
    );
  });

  const shutdown = async () => {
    clearInterval(webhookRetryWorker);
    clearInterval(lifecycleWorker);
    server.close();
    await store.close();
    process.exit(0);
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
