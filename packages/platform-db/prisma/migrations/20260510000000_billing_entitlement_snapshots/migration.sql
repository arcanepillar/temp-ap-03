ALTER TABLE "AppChannel"
  ADD COLUMN "channelPlatform" TEXT,
  ADD COLUMN "isListableFromUi" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "siteId" TEXT,
  ADD COLUMN "siteUrl" TEXT,
  ADD COLUMN "rawPayload" JSONB,
  ADD COLUMN "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "SubscriptionSnapshot"
  ADD COLUMN "planKey" TEXT,
  ADD COLUMN "billingInterval" TEXT,
  ADD COLUMN "priceCents" INTEGER,
  ADD COLUMN "currencyCode" TEXT,
  ADD COLUMN "selectedChannelIds" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
  ADD COLUMN "entitlementsJson" JSONB,
  ADD COLUMN "catalogVersion" TEXT,
  ADD COLUMN "reconciliationStatus" TEXT;
