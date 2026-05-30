-- Store the latest publish-time quality/performance report for editor display.
ALTER TABLE "PageProject" ADD COLUMN "latestQualityReportJson" JSONB;
