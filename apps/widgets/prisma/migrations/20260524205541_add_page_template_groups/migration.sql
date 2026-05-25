-- CreateTable
CREATE TABLE "PageTemplateGroup" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "thumbnailUrl" TEXT,
    "minTier" TEXT NOT NULL DEFAULT 'pro',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PageTemplateGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PageTemplateGroupItem" (
    "id" SERIAL NOT NULL,
    "pageTemplateGroupId" INTEGER NOT NULL,
    "widgetConfigId" INTEGER NOT NULL,
    "regionName" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PageTemplateGroupItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PageTemplateGroup_slug_key" ON "PageTemplateGroup"("slug");

-- AddForeignKey
ALTER TABLE "PageTemplateGroupItem" ADD CONSTRAINT "PageTemplateGroupItem_pageTemplateGroupId_fkey" FOREIGN KEY ("pageTemplateGroupId") REFERENCES "PageTemplateGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PageTemplateGroupItem" ADD CONSTRAINT "PageTemplateGroupItem_widgetConfigId_fkey" FOREIGN KEY ("widgetConfigId") REFERENCES "WidgetConfig"("id") ON DELETE CASCADE ON UPDATE CASCADE;
