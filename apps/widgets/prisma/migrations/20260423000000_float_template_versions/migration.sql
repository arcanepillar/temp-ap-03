ALTER TABLE "WidgetTemplate"
    ALTER COLUMN "version" SET DATA TYPE DOUBLE PRECISION USING "version"::double precision,
    ALTER COLUMN "version" SET DEFAULT 1;

ALTER TABLE "StoreWidgetTemplate"
    ALTER COLUMN "version" SET DATA TYPE DOUBLE PRECISION USING "version"::double precision,
    ALTER COLUMN "version" SET DEFAULT 1;
