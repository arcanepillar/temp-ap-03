-- CreateTable
CREATE TABLE "RestorePoint" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "channelId" INTEGER NOT NULL DEFAULT 1,
    "templateFile" TEXT NOT NULL,
    "entityId" TEXT,
    "pageLabel" TEXT,
    "widgetCount" INTEGER NOT NULL DEFAULT 0,
    "regionsJson" TEXT NOT NULL,
    "trigger" TEXT NOT NULL DEFAULT 'pre_duplicate',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RestorePoint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RestorePoint_storeHash_channelId_templateFile_entityId_crea_idx" ON "RestorePoint"("storeHash", "channelId", "templateFile", "entityId", "createdAt");

-- AddForeignKey
ALTER TABLE "RestorePoint" ADD CONSTRAINT "RestorePoint_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE CASCADE ON UPDATE CASCADE;
