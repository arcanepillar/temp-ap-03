-- Adds flexible store-scoped design tokens for Canvas editor and publish CSS.
ALTER TABLE "StoreSettings" ADD COLUMN "designTokensJson" JSONB;
