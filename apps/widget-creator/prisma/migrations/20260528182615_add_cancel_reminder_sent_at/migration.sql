-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "cancelReminderSentAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "MerchantWidgetTemplate_storeHash_archivedAt_idx" ON "MerchantWidgetTemplate"("storeHash", "archivedAt");
