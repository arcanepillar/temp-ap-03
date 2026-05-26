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
CREATE TABLE "StoreUser" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "StoreUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchantWidgetTemplate" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "bcTemplateUuid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "thumbnailUrl" TEXT,
    "lastKnownVersion" DOUBLE PRECISION,
    "lastKnownHash" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MerchantWidgetTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchantWidgetVersion" (
    "id" SERIAL NOT NULL,
    "merchantWidgetTemplateId" INTEGER NOT NULL,
    "storeHash" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'publish',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "templateHtml" TEXT NOT NULL,
    "templateCss" TEXT,
    "templateJs" TEXT,
    "storefrontApiQuery" TEXT,
    "schema" JSONB,
    "contentHash" TEXT NOT NULL,
    "createdByUserId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MerchantWidgetVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WidgetPlacement" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "channelId" INTEGER NOT NULL,
    "pageTemplate" TEXT NOT NULL,
    "entityId" TEXT,
    "regionName" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "label" TEXT,
    "overrideJson" JSONB,
    "bcPlacementUuid" TEXT,
    "merchantWidgetTemplateId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WidgetPlacement_pkey" PRIMARY KEY ("id")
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
CREATE UNIQUE INDEX "StoreUser_userId_storeHash_key" ON "StoreUser"("userId", "storeHash");

-- CreateIndex
CREATE INDEX "MerchantWidgetTemplate_storeHash_idx" ON "MerchantWidgetTemplate"("storeHash");

-- CreateIndex
CREATE UNIQUE INDEX "MerchantWidgetTemplate_storeHash_bcTemplateUuid_key" ON "MerchantWidgetTemplate"("storeHash", "bcTemplateUuid");

-- CreateIndex
CREATE UNIQUE INDEX "MerchantWidgetVersion_merchantWidgetTemplateId_versionNumber_key" ON "MerchantWidgetVersion"("merchantWidgetTemplateId", "versionNumber");

-- CreateIndex
CREATE INDEX "MerchantWidgetVersion_storeHash_createdAt_idx" ON "MerchantWidgetVersion"("storeHash", "createdAt");

-- CreateIndex
CREATE INDEX "WidgetPlacement_storeHash_channelId_pageTemplate_entityId_idx" ON "WidgetPlacement"("storeHash", "channelId", "pageTemplate", "entityId");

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
ALTER TABLE "MerchantWidgetVersion" ADD CONSTRAINT "MerchantWidgetVersion_merchantWidgetTemplateId_fkey" FOREIGN KEY ("merchantWidgetTemplateId") REFERENCES "MerchantWidgetTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WidgetPlacement" ADD CONSTRAINT "WidgetPlacement_merchantWidgetTemplateId_fkey" FOREIGN KEY ("merchantWidgetTemplateId") REFERENCES "MerchantWidgetTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
