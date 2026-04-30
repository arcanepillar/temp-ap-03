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

function getStringEnv(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

function getNumberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }

  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getCancelModeEnv(): CancelMode {
  return process.env.CANCEL_MODE === "immediate" ? "immediate" : "period_end";
}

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

async function start(): Promise<void> {
  const port = getNumberEnv("PORT", 4010);
  const stateFile = path.resolve(
    process.cwd(),
    getStringEnv("STATE_FILE", "./data/state.json"),
  );

  let cancelMode = getCancelModeEnv();

  const config: RuntimeConfig = {
    port,
    partnerAccountUuid: getStringEnv("PARTNER_ACCOUNT_UUID", "test-partner"),
    accountApiToken: getStringEnv("ACCOUNT_API_TOKEN", "test-token"),
    applicationId: getStringEnv("APPLICATION_ID", "test-app"),
    stateFile,
    databaseUrl: process.env.DATABASE_URL,
    defaultPeriodDays: getNumberEnv("DEFAULT_PERIOD_DAYS", 30),
    baseUrl: `http://localhost:${port}`,
    webhookTargetUrl: process.env.WEBHOOK_TARGET_URL,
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
