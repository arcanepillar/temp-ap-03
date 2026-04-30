-- Split templatePayload into discrete editable columns.
-- The old payload stored a BC widget template JSON object; the 'template' key held the
-- Handlebars markup. We extract it to seed templateHtml and drop the opaque blob.

ALTER TABLE "WidgetTemplate"
    ADD COLUMN "templateHtml"       TEXT NOT NULL DEFAULT '',
    ADD COLUMN "templateCss"        TEXT,
    ADD COLUMN "templateJs"         TEXT,
    ADD COLUMN "storefrontApiQuery" TEXT,
    ADD COLUMN "schema"             JSONB;

-- Seed templateHtml from the existing payload where possible.
UPDATE "WidgetTemplate"
    SET "templateHtml" = COALESCE("templatePayload"->>'template', '');

ALTER TABLE "WidgetTemplate" DROP COLUMN "templatePayload";
