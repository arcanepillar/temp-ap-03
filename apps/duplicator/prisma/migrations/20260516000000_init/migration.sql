-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "username" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Store" (
    "id" SERIAL NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "accessToken" TEXT,
    "scope" TEXT,
    "adminId" INTEGER,
    "merchantAccountUuid" TEXT,
    "uninstalledAt" TIMESTAMP(3),

    CONSTRAINT "Store_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Plan" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'free',
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "channelCount" INTEGER NOT NULL DEFAULT 1,
    "lockedChannelId" INTEGER,
    "activatedChannelIds" INTEGER[],
    "billingStatus" TEXT NOT NULL DEFAULT 'active',
    "subscriptionId" TEXT,
    "billingInterval" TEXT,
    "currencyCode" TEXT,
    "priceCents" INTEGER,
    "providerProductLevel" TEXT,
    "catalogVersion" TEXT,
    "reconciliationStatus" TEXT,
    "entitlementsJson" JSONB,
    "trialEndsAt" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelScheduledAt" TIMESTAMP(3),
    "lastTrialReminderSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingChange" (
    "id" SERIAL NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "targetTier" TEXT,
    "targetChannelIds" INTEGER[],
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
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DuplicationLog" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "channelId" INTEGER NOT NULL DEFAULT 1,
    "sourceTemplate" TEXT NOT NULL,
    "sourceEntity" TEXT,
    "destTemplate" TEXT NOT NULL,
    "destEntity" TEXT,
    "widgetsCopied" INTEGER NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'full',
    "status" TEXT NOT NULL DEFAULT 'success',
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DuplicationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RestorePoint" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "channelId" INTEGER NOT NULL DEFAULT 1,
    "templateFile" TEXT NOT NULL,
    "entityId" TEXT,
    "pageLabel" TEXT,
    "widgetCount" INTEGER NOT NULL DEFAULT 0,
    "regionsJson" TEXT NOT NULL,
    "trigger" TEXT NOT NULL DEFAULT 'pre_duplicate',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RestorePoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreUser" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "StoreUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppEvent" (
    "id" TEXT NOT NULL,
    "storeHash" TEXT NOT NULL,
    "appSlug" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "eventVersion" INTEGER NOT NULL DEFAULT 1,
    "planTier" TEXT,
    "requestId" TEXT,
    "metadata" JSONB,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSyncEvent" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformSyncEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_userId_key" ON "User"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Store_storeHash_key" ON "Store"("storeHash");

-- CreateIndex
CREATE UNIQUE INDEX "Plan_storeHash_key" ON "Plan"("storeHash");

-- CreateIndex
CREATE UNIQUE INDEX "BillingChange_redirectNonce_key" ON "BillingChange"("redirectNonce");

-- CreateIndex
CREATE INDEX "BillingChange_storeHash_status_createdAt_idx" ON "BillingChange"("storeHash", "status", "createdAt");

-- CreateIndex
CREATE INDEX "RestorePoint_storeHash_channelId_templateFile_entityId_crea_idx" ON "RestorePoint"("storeHash", "channelId", "templateFile", "entityId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StoreUser_userId_storeHash_key" ON "StoreUser"("userId", "storeHash");

-- CreateIndex
CREATE INDEX "AppEvent_storeHash_occurredAt_idx" ON "AppEvent"("storeHash", "occurredAt");

-- CreateIndex
CREATE INDEX "AppEvent_eventType_occurredAt_idx" ON "AppEvent"("eventType", "occurredAt");

-- CreateIndex
CREATE INDEX "AppEvent_requestId_idx" ON "AppEvent"("requestId");

-- CreateIndex
CREATE INDEX "PlatformSyncEvent_status_nextAttemptAt_idx" ON "PlatformSyncEvent"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "PlatformSyncEvent_eventType_createdAt_idx" ON "PlatformSyncEvent"("eventType", "createdAt");

-- CreateIndex
CREATE INDEX "PlatformSyncEvent_deliveredAt_idx" ON "PlatformSyncEvent"("deliveredAt");

-- AddForeignKey
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingChange" ADD CONSTRAINT "BillingChange_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicationLog" ADD CONSTRAINT "DuplicationLog_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RestorePoint" ADD CONSTRAINT "RestorePoint_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;
