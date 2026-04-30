-- Create widget-template and placement tables in their original payload shape.
-- The following split migration converts WidgetTemplate.templatePayload into
-- discrete editable template columns.

CREATE TABLE "WidgetTemplate" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "thumbnailUrl" TEXT,
    "minTier" TEXT NOT NULL DEFAULT 'free',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "templatePayload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WidgetTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WidgetConfig" (
    "id" SERIAL NOT NULL,
    "widgetTemplateId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "previewImageUrl" TEXT,
    "configJson" JSONB NOT NULL,
    "styleJson" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "WidgetConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StoreWidgetTemplate" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "widgetTemplateId" INTEGER NOT NULL,
    "bcTemplateUuid" TEXT NOT NULL,

    CONSTRAINT "StoreWidgetTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChannelTemplate" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "channelId" INTEGER NOT NULL,
    "widgetTemplateId" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ChannelTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MerchantWidgetTemplate" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "bcTemplateUuid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "thumbnailUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MerchantWidgetTemplate_pkey" PRIMARY KEY ("id")
);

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
    "widgetConfigId" INTEGER,
    "merchantWidgetTemplateId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WidgetPlacement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WidgetTemplate_slug_key" ON "WidgetTemplate"("slug");
CREATE UNIQUE INDEX "StoreWidgetTemplate_storeHash_widgetTemplateId_key" ON "StoreWidgetTemplate"("storeHash", "widgetTemplateId");
CREATE UNIQUE INDEX "ChannelTemplate_storeHash_channelId_widgetTemplateId_key" ON "ChannelTemplate"("storeHash", "channelId", "widgetTemplateId");
CREATE UNIQUE INDEX "MerchantWidgetTemplate_storeHash_bcTemplateUuid_key" ON "MerchantWidgetTemplate"("storeHash", "bcTemplateUuid");
CREATE INDEX "MerchantWidgetTemplate_storeHash_idx" ON "MerchantWidgetTemplate"("storeHash");
CREATE INDEX "WidgetPlacement_storeHash_channelId_pageTemplate_entityId_idx" ON "WidgetPlacement"("storeHash", "channelId", "pageTemplate", "entityId");

ALTER TABLE "WidgetConfig"
    ADD CONSTRAINT "WidgetConfig_widgetTemplateId_fkey"
    FOREIGN KEY ("widgetTemplateId") REFERENCES "WidgetTemplate"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StoreWidgetTemplate"
    ADD CONSTRAINT "StoreWidgetTemplate_widgetTemplateId_fkey"
    FOREIGN KEY ("widgetTemplateId") REFERENCES "WidgetTemplate"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ChannelTemplate"
    ADD CONSTRAINT "ChannelTemplate_widgetTemplateId_fkey"
    FOREIGN KEY ("widgetTemplateId") REFERENCES "WidgetTemplate"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WidgetPlacement"
    ADD CONSTRAINT "WidgetPlacement_widgetConfigId_fkey"
    FOREIGN KEY ("widgetConfigId") REFERENCES "WidgetConfig"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "WidgetPlacement"
    ADD CONSTRAINT "WidgetPlacement_merchantWidgetTemplateId_fkey"
    FOREIGN KEY ("merchantWidgetTemplateId") REFERENCES "MerchantWidgetTemplate"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
