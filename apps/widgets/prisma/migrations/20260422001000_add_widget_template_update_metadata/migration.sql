ALTER TABLE "WidgetTemplate"
    ADD COLUMN "versionNotes" TEXT,
    ADD COLUMN "compatibilityLevel" TEXT NOT NULL DEFAULT 'safe';

ALTER TABLE "StoreWidgetTemplate"
    ADD COLUMN "lastUpdateAttemptAt" TIMESTAMP(3),
    ADD COLUMN "lastUpdateError" TEXT;
