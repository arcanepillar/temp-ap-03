-- CreateTable
CREATE TABLE "Plan" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'free',
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "channelCount" INTEGER NOT NULL DEFAULT 1,
    "billingStatus" TEXT NOT NULL DEFAULT 'active',
    "subscriptionId" TEXT,
    "trialEndsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DuplicationLog" (
    "id" SERIAL NOT NULL,
    "storeHash" TEXT NOT NULL,
    "channelId" INTEGER NOT NULL DEFAULT 1,
    "sourceTemplate" TEXT NOT NULL,
    "sourceEntity" TEXT,
    "destTemplate" TEXT NOT NULL,
    "destEntity" TEXT,
    "widgetsCopied" INTEGER NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'full',
    "status" TEXT NOT NULL DEFAULT 'success',
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DuplicationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Plan_storeHash_key" ON "Plan"("storeHash");

-- AddForeignKey
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicationLog" ADD CONSTRAINT "DuplicationLog_storeHash_fkey" FOREIGN KEY ("storeHash") REFERENCES "Store"("storeHash") ON DELETE RESTRICT ON UPDATE CASCADE;
