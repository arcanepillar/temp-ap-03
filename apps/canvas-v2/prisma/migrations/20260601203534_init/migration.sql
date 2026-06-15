-- CreateTable
CREATE TABLE "Store" (
    "id" SERIAL NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "accessToken" TEXT,
    "adminId" INTEGER,
    "scope" TEXT,
    "uninstalledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Store_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Plan" (
    "id" SERIAL NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'free',
    "billingStatus" TEXT NOT NULL DEFAULT 'active',
    "subscriptionId" TEXT,
    "currentPeriodEnd" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CanvasProject" (
    "id" SERIAL NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "channelId" INTEGER NOT NULL,
    "targetKind" TEXT NOT NULL,
    "targetRef" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "currentRevision" INTEGER NOT NULL DEFAULT 1,
    "r2Key" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "scopeMode" TEXT NOT NULL DEFAULT 'channel',
    "lastPublishedAt" TIMESTAMP(3),
    "latestQualityReportJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CanvasProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CanvasRevision" (
    "id" SERIAL NOT NULL,
    "projectId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "r2Key" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "CanvasRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CanvasCustomBlock" (
    "id" SERIAL NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "name" TEXT NOT NULL,
    "thumbnail" TEXT,
    "r2Key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CanvasCustomBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CanvasWidgetMapping" (
    "id" SERIAL NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "channelId" INTEGER NOT NULL,
    "targetRef" TEXT NOT NULL,
    "templateUuid" TEXT,
    "configurationUuid" TEXT,
    "placementUuid" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CanvasWidgetMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreUser" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "storeHash" VARCHAR(10) NOT NULL,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "StoreUser_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Store_storeHash_key" ON "Store"("storeHash");

-- CreateIndex
CREATE UNIQUE INDEX "Plan_storeHash_key" ON "Plan"("storeHash");

-- CreateIndex
CREATE UNIQUE INDEX "CanvasProject_projectId_key" ON "CanvasProject"("projectId");

-- CreateIndex
CREATE INDEX "CanvasProject_storeHash_channelId_targetKind_idx" ON "CanvasProject"("storeHash", "channelId", "targetKind");

-- CreateIndex
CREATE UNIQUE INDEX "CanvasProject_storeHash_channelId_targetKind_targetRef_key" ON "CanvasProject"("storeHash", "channelId", "targetKind", "targetRef");

-- CreateIndex
CREATE INDEX "CanvasRevision_projectId_publishedAt_idx" ON "CanvasRevision"("projectId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CanvasRevision_projectId_revision_key" ON "CanvasRevision"("projectId", "revision");

-- CreateIndex
CREATE INDEX "CanvasCustomBlock_storeHash_idx" ON "CanvasCustomBlock"("storeHash");

-- CreateIndex
CREATE INDEX "CanvasWidgetMapping_storeHash_channelId_idx" ON "CanvasWidgetMapping"("storeHash", "channelId");

-- CreateIndex
CREATE UNIQUE INDEX "CanvasWidgetMapping_storeHash_channelId_targetRef_key" ON "CanvasWidgetMapping"("storeHash", "channelId", "targetRef");

-- CreateIndex
CREATE UNIQUE INDEX "StoreUser_userId_storeHash_key" ON "StoreUser"("userId", "storeHash");

-- AddForeignKey
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasProject" ADD CONSTRAINT "CanvasProject_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasRevision" ADD CONSTRAINT "CanvasRevision_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "CanvasProject"("projectId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasCustomBlock" ADD CONSTRAINT "CanvasCustomBlock_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasWidgetMapping" ADD CONSTRAINT "CanvasWidgetMapping_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;
