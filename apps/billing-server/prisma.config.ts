/**
 * Prisma configuration for the billing test server.
 *
 * Loads DATABASE_URL from the environment (via dotenv) so that `prisma migrate`
 * and the Prisma client resolve the same Postgres database that the server uses
 * at runtime. The schema and migration paths are kept at their conventional
 * locations under `prisma/`.
 *
 * This file is only executed by the Prisma CLI — it is not imported by
 * application code.
 */
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
