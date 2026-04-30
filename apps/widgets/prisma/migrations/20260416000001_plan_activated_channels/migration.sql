-- Add activatedChannelIds to Plan for paid-plan explicit channel allowlist.
-- Default is an empty array; the app treats empty as "not yet configured".
ALTER TABLE "Plan" ADD COLUMN "activatedChannelIds" INTEGER[] NOT NULL DEFAULT '{}';
