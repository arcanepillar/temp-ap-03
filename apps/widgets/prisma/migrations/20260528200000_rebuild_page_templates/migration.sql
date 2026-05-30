-- Drop the old page template models
DROP TABLE IF EXISTS "PageTemplateGroupItem";
DROP TABLE IF EXISTS "PageTemplateGroup";

-- Create new PageTemplate model
CREATE TABLE "PageTemplate" (
    "id"           SERIAL          NOT NULL,
    "name"         TEXT            NOT NULL,
    "slug"         TEXT            NOT NULL,
    "description"  TEXT,
    "thumbnailUrl" TEXT,
    "templateBody" JSONB           NOT NULL,
    "isActive"     BOOLEAN         NOT NULL DEFAULT true,
    "createdAt"    TIMESTAMP(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3)    NOT NULL,

    CONSTRAINT "PageTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PageTemplate_slug_key" ON "PageTemplate"("slug");

-- Create PageTemplateDependency join table
CREATE TABLE "PageTemplateDependency" (
    "id"               SERIAL  NOT NULL,
    "pageTemplateId"   INTEGER NOT NULL,
    "widgetTemplateId" INTEGER NOT NULL,
    "placeholderUuid"  TEXT,

    CONSTRAINT "PageTemplateDependency_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PageTemplateDependency_pageTemplateId_widgetTemplateId_key"
    ON "PageTemplateDependency"("pageTemplateId", "widgetTemplateId");

ALTER TABLE "PageTemplateDependency"
    ADD CONSTRAINT "PageTemplateDependency_pageTemplateId_fkey"
    FOREIGN KEY ("pageTemplateId") REFERENCES "PageTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PageTemplateDependency"
    ADD CONSTRAINT "PageTemplateDependency_widgetTemplateId_fkey"
    FOREIGN KEY ("widgetTemplateId") REFERENCES "WidgetTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
