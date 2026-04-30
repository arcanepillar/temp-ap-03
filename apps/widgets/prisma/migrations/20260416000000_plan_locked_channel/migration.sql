-- AlterTable: add nullable lockedChannelId to Plan for free-plan per-channel locking
ALTER TABLE "Plan" ADD COLUMN "lockedChannelId" INTEGER;
