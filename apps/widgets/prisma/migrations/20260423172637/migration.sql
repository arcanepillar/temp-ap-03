/*
  Warnings:

  - You are about to drop the column `duplicateCount` on the `Plan` table. All the data in the column will be lost.
  - You are about to drop the `DuplicationLog` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `RestorePoint` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "DuplicationLog" DROP CONSTRAINT "DuplicationLog_storeHash_fkey";

-- DropForeignKey
ALTER TABLE "RestorePoint" DROP CONSTRAINT "RestorePoint_storeHash_fkey";

-- AlterTable
ALTER TABLE "BillingChange" ALTER COLUMN "targetChannelIds" DROP DEFAULT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Plan" DROP COLUMN "duplicateCount",
ALTER COLUMN "activatedChannelIds" DROP DEFAULT;

-- DropTable
DROP TABLE "DuplicationLog";

-- DropTable
DROP TABLE "RestorePoint";
