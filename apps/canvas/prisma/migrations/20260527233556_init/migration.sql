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
    "adminId" INTEGER,
    "merchantAccountUuid" TEXT,
    "scope" TEXT,
    "uninstalledAt" TIMESTAMP(3),

    CONSTRAINT "Store_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Plan" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'free',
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
    "channelCount" INTEGER NOT NULL DEFAULT 1,
    "activatedChannelIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "lockedChannelId" INTEGER,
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
CREATE TABLE "PageProject" (
    "id" SERIAL NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "channelId" INTEGER NOT NULL,
    "bcPageId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "currentRevision" INTEGER NOT NULL DEFAULT 1,
    "r2Key" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "lastPublishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PageProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PageRevision" (
    "id" SERIAL NOT NULL,
    "projectId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "r2Key" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "PageRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreSettings" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "brandColor" TEXT,
    "brandFont" TEXT,
    "customCss" TEXT,
    "logoUrl" TEXT,

    CONSTRAINT "StoreSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomBlock" (
    "id" SERIAL NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "name" TEXT NOT NULL,
    "thumbnail" TEXT,
    "r2Key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomBlock_pkey" PRIMARY KEY ("id")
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
CREATE UNIQUE INDEX "PageProject_projectId_key" ON "PageProject"("projectId");

-- CreateIndex
CREATE INDEX "PageProject_storeHash_channelId_idx" ON "PageProject"("storeHash", "channelId");

-- CreateIndex
CREATE UNIQUE INDEX "PageProject_storeHash_channelId_bcPageId_key" ON "PageProject"("storeHash", "channelId", "bcPageId");

-- CreateIndex
CREATE INDEX "PageRevision_projectId_publishedAt_idx" ON "PageRevision"("projectId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PageRevision_projectId_revision_key" ON "PageRevision"("projectId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "StoreSettings_storeHash_key" ON "StoreSettings"("storeHash");

-- CreateIndex
CREATE INDEX "CustomBlock_storeHash_idx" ON "CustomBlock"("storeHash");

-- CreateIndex
CREATE UNIQUE INDEX "StoreUser_userId_storeHash_key" ON "StoreUser"("userId", "storeHash");

-- CreateIndex
CREATE INDEX "PlatformSyncEvent_status_nextAttemptAt_idx" ON "PlatformSyncEvent"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "PlatformSyncEvent_eventType_createdAt_idx" ON "PlatformSyncEvent"("eventType", "createdAt");

-- AddForeignKey
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingChange" ADD CONSTRAINT "BillingChange_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PageProject" ADD CONSTRAINT "PageProject_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PageRevision" ADD CONSTRAINT "PageRevision_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "PageProject"("projectId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreSettings" ADD CONSTRAINT "StoreSettings_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomBlock" ADD CONSTRAINT "CustomBlock_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;
