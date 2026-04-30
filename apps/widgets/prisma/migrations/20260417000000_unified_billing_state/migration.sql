-- Add durable Unified Billing state to Store and Plan, and introduce BillingChange.
ALTER TABLE "Store"
    ADD COLUMN "merchantAccountUuid" TEXT,
    ADD COLUMN "uninstalledAt" TIMESTAMP(3);

ALTER TABLE "Plan"
    ADD COLUMN "currentPeriodEnd" TIMESTAMP(3),
    ADD COLUMN "cancelScheduledAt" TIMESTAMP(3);

CREATE TABLE "BillingChange" (
    "id" SERIAL NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "targetTier" TEXT,
    "targetChannelIds" INTEGER[] NOT NULL DEFAULT '{}',
    "quotedAmount" DECIMAL(10,2) NOT NULL,
    "currencyCode" TEXT NOT NULL DEFAULT 'USD',
    "billingInterval" TEXT NOT NULL DEFAULT 'MONTH',
    "targetSubscriptionId" TEXT,
    "checkoutId" TEXT,
    "checkoutUrl" TEXT,
    "redirectNonce" TEXT NOT NULL,
    "effectiveAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingChange_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BillingChange_redirectNonce_key" ON "BillingChange"("redirectNonce");
CREATE INDEX "BillingChange_storeHash_status_createdAt_idx" ON "BillingChange"("storeHash", "status", "createdAt");

ALTER TABLE "BillingChange"
    ADD CONSTRAINT "BillingChange_storeHash_fkey"
    FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash")
    ON DELETE CASCADE ON UPDATE CASCADE;
