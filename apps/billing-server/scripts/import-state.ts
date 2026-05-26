/**
 * One-shot CLI script that seeds a Postgres database from a JSON state file.
 *
 * The billing test server was originally file-backed (a single `state.json`).
 * When Postgres support was added, this script was introduced so that existing
 * `state.json` snapshots captured during earlier development sessions could be
 * migrated to the database without losing test history.
 *
 * Usage:
 *   npx ts-node scripts/import-state.ts [path/to/state.json]
 *
 * Falls back to `./data/state.json` (or $STATE_FILE) when no argument is given.
 * Requires DATABASE_URL to be set in the environment.
 *
 * All inserts use ON CONFLICT DO NOTHING so the script is safe to re-run
 * against a database that already contains some of the same records.
 */
import fs from "node:fs/promises";
import { Pool } from "pg";

import {
  CheckoutRecord,
  StateShape,
  SubscriptionRecord,
} from "../src/types";

/** Reads a required environment variable and throws if it is absent or empty. */
function getRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/** Coerces an optional ISO string from the JSON dump into a Date, or null. */
function parseDate(value: string | null | undefined): Date | null {
  return value ? new Date(value) : null;
}

/**
 * Upserts the MerchantAccount and StoreScope rows required before any
 * Checkout or Subscription can reference them (FK constraints).
 *
 * Uses ON CONFLICT … DO UPDATE so repeated runs are idempotent and the
 * `updatedAt` timestamp stays fresh without creating duplicates.
 */
async function ensureStoreScope(pool: Pool, accountId: string, scopeId: string) {
  const account = await pool.query<{ id: number }>(
    `INSERT INTO "MerchantAccount" ("accountId", "updatedAt")
     VALUES ($1, $2)
     ON CONFLICT ("accountId") DO UPDATE SET "updatedAt" = EXCLUDED."updatedAt"
     RETURNING "id"`,
    [accountId, new Date()],
  );

  await pool.query(
    `INSERT INTO "StoreScope" ("scopeId", "merchantAccountId", "updatedAt")
     VALUES ($1, $2, $3)
     ON CONFLICT ("scopeId") DO UPDATE SET "updatedAt" = EXCLUDED."updatedAt"`,
    [scopeId, account.rows[0].id, new Date()],
  );
}

/**
 * Inserts a single subscription from the JSON dump into Postgres.
 *
 * The `scopeType` and `productType` columns are hardcoded to 'STORE' and
 * 'APPLICATION' because the old file-based format did not store them — all
 * existing data was implicitly STORE / APPLICATION.
 *
 * ON CONFLICT DO NOTHING means the import skips records that already exist,
 * so the script is safe to re-run.
 */
async function importSubscription(pool: Pool, subscription: SubscriptionRecord) {
  await ensureStoreScope(pool, subscription.accountId, subscription.scopeId);
  await pool.query(
    `INSERT INTO "Subscription" (
      "id", "accountId", "activationDate", "billingInterval", "currentPeriodEnd",
      "updatedAt", "status", "scopeId", "scopeType", "priceValue", "currencyCode",
      "productId", "productType", "productLevel", "cancelledAt", "trialEndsAt"
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, 'STORE', $9, $10, $11, 'APPLICATION', $12, $13, $14
    )
    ON CONFLICT ("id") DO NOTHING`,
    [
      subscription.id,
      subscription.accountId,
      parseDate(subscription.activationDate),
      subscription.billingInterval,
      parseDate(subscription.currentPeriodEnd),
      parseDate(subscription.updatedAt),
      subscription.status,
      subscription.scopeId,
      subscription.pricePerInterval.value,
      subscription.pricePerInterval.currencyCode,
      subscription.product.id,
      subscription.product.productLevel,
      parseDate(subscription.cancelledAt),
      parseDate(subscription.trialEndsAt),
    ],
  );
}

/**
 * Inserts a single checkout from the JSON dump into Postgres.
 *
 * Several fields that did not exist in the old file format have fallback
 * values applied:
 * - `requestJson` / `responseJson` default to `{ imported: true }` when absent.
 * - `completionJson` is stored as NULL when absent (the checkout may not have
 *   been completed before the snapshot was taken).
 * - `expiresAt` defaults to 24 hours from now when not present in the dump
 *   (legacy checkouts were never given an explicit expiry).
 */
async function importCheckout(pool: Pool, checkout: CheckoutRecord) {
  await ensureStoreScope(pool, checkout.accountId, checkout.scopeId);
  await pool.query(
    `INSERT INTO "Checkout" (
      "id", "status", "checkoutUrl", "redirectUrl", "accountId", "scopeId",
      "scopeType", "productId", "productType", "productLevel", "billingInterval",
      "priceValue", "currencyCode", "subscriptionId", "description", "trialDays",
      "requestJson", "responseJson", "completionJson", "expiresAt", "createdAt", "updatedAt"
    ) VALUES (
      $1, $2, $3, $4, $5, $6, 'STORE', $7, 'APPLICATION', $8, $9,
      $10, $11, $12, $13, $14, $15::jsonb, $16::jsonb, $17::jsonb, $18, $19, $20
    )
    ON CONFLICT ("id") DO NOTHING`,
    [
      checkout.id,
      checkout.status,
      checkout.checkoutUrl,
      checkout.redirectUrl,
      checkout.accountId,
      checkout.scopeId,
      checkout.productId,
      checkout.productLevel,
      checkout.billingInterval,
      checkout.priceValue,
      checkout.currencyCode,
      checkout.subscriptionId,
      checkout.description,
      checkout.trialDays ?? null,
      JSON.stringify(checkout.requestJson ?? { imported: true }),
      JSON.stringify(checkout.responseJson ?? { imported: true }),
      checkout.completionJson === undefined
        ? null
        : JSON.stringify(checkout.completionJson),
      parseDate(checkout.expiresAt) ?? new Date(Date.now() + 24 * 60 * 60 * 1000),
      parseDate(checkout.createdAt),
      parseDate(checkout.updatedAt),
    ],
  );
}

/** Entry point: reads the state file, imports all subscriptions and checkouts, then exits. */
async function main() {
  const stateFile = process.argv[2] ?? process.env.STATE_FILE ?? "./data/state.json";
  const raw = await fs.readFile(stateFile, "utf8");
  const state = JSON.parse(raw) as StateShape;
  const pool = new Pool({ connectionString: getRequiredEnv("DATABASE_URL") });

  try {
    for (const subscription of state.subscriptions ?? []) {
      await importSubscription(pool, subscription);
    }

    for (const checkout of state.checkouts ?? []) {
      await importCheckout(pool, checkout);
    }
  } finally {
    await pool.end();
  }

  console.log(
    `Imported ${(state.checkouts ?? []).length} checkouts and ${(state.subscriptions ?? []).length} subscriptions from ${stateFile}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
