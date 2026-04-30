-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "MerchantAccount" (
    "id" SERIAL NOT NULL,
    "accountId" TEXT NOT NULL,
    "displayName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MerchantAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreScope" (
    "id" SERIAL NOT NULL,
    "scopeId" VARCHAR(32) NOT NULL,
    "scopeType" TEXT NOT NULL DEFAULT 'STORE',
    "merchantAccountId" INTEGER NOT NULL,
    "displayName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreScope_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Checkout" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "checkoutUrl" TEXT NOT NULL,
    "redirectUrl" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "scopeId" VARCHAR(32) NOT NULL,
    "scopeType" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productType" TEXT NOT NULL,
    "productLevel" TEXT NOT NULL,
    "billingInterval" TEXT NOT NULL,
    "priceValue" DECIMAL(10,2) NOT NULL,
    "currencyCode" TEXT NOT NULL DEFAULT 'USD',
    "subscriptionId" TEXT,
    "description" TEXT NOT NULL,
    "trialDays" INTEGER,
    "requestJson" JSONB NOT NULL,
    "responseJson" JSONB NOT NULL,
    "completionJson" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Checkout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "activationDate" TIMESTAMP(3) NOT NULL,
    "billingInterval" TEXT NOT NULL,
    "currentPeriodEnd" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "scopeId" VARCHAR(32) NOT NULL,
    "scopeType" TEXT NOT NULL,
    "priceValue" DECIMAL(10,2) NOT NULL,
    "currencyCode" TEXT NOT NULL DEFAULT 'USD',
    "productId" TEXT NOT NULL,
    "productType" TEXT NOT NULL,
    "productLevel" TEXT NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "trialEndsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingEvent" (
    "id" SERIAL NOT NULL,
    "type" TEXT NOT NULL,
    "checkoutId" TEXT,
    "subscriptionId" TEXT,
    "payloadJson" JSONB NOT NULL,
    "responseJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MerchantAccount_accountId_key" ON "MerchantAccount"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "StoreScope_scopeId_key" ON "StoreScope"("scopeId");

-- CreateIndex
CREATE INDEX "StoreScope_merchantAccountId_idx" ON "StoreScope"("merchantAccountId");

-- CreateIndex
CREATE INDEX "Checkout_scopeId_status_createdAt_idx" ON "Checkout"("scopeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Checkout_subscriptionId_idx" ON "Checkout"("subscriptionId");

-- CreateIndex
CREATE INDEX "Subscription_scopeId_productId_productType_status_idx" ON "Subscription"("scopeId", "productId", "productType", "status");

-- CreateIndex
CREATE INDEX "Subscription_accountId_idx" ON "Subscription"("accountId");

-- CreateIndex
CREATE INDEX "BillingEvent_type_createdAt_idx" ON "BillingEvent"("type", "createdAt");

-- CreateIndex
CREATE INDEX "BillingEvent_checkoutId_idx" ON "BillingEvent"("checkoutId");

-- CreateIndex
CREATE INDEX "BillingEvent_subscriptionId_idx" ON "BillingEvent"("subscriptionId");

-- AddForeignKey
ALTER TABLE "StoreScope" ADD CONSTRAINT "StoreScope_merchantAccountId_fkey" FOREIGN KEY ("merchantAccountId") REFERENCES "MerchantAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checkout" ADD CONSTRAINT "Checkout_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "MerchantAccount"("accountId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checkout" ADD CONSTRAINT "Checkout_scopeId_fkey" FOREIGN KEY ("scopeId") REFERENCES "StoreScope"("scopeId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checkout" ADD CONSTRAINT "Checkout_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "MerchantAccount"("accountId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_scopeId_fkey" FOREIGN KEY ("scopeId") REFERENCES "StoreScope"("scopeId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingEvent" ADD CONSTRAINT "BillingEvent_checkoutId_fkey" FOREIGN KEY ("checkoutId") REFERENCES "Checkout"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingEvent" ADD CONSTRAINT "BillingEvent_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;
