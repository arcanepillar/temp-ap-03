/**
 * @module prisma
 *
 * Singleton Prisma client for the Widget Creator app. Uses the PrismaPg adapter
 * (serverless-compatible Postgres driver) instead of the default tcp connection pool
 * so the same client works in Railway's always-on container and any future edge/lambda
 * deployment.
 *
 * The global cache pattern (`global.prisma`) prevents Vite Fast Refresh from opening
 * a new connection pool on every HMR module reload in development. In production the
 * module is only evaluated once so the cache is not needed but is harmless.
 *
 * Startup fails fast with a clear error when DATABASE_URL is missing to catch
 * misconfigured Railway service variables before the server accepts traffic.
 */
import { PrismaClient } from '@/lib/generated/prisma/client';
import { PrismaPg } from "@prisma/adapter-pg";

declare global {
    var prisma: PrismaClient | undefined;
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
    throw new Error('Missing required environment variable: DATABASE_URL');
}

/**
 * Prisma's generated client is cached on `global` during development so Fast Refresh
 * does not open a new Postgres pool on every module reload.
 */
const prisma = global.prisma ?? new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
  log: ['warn', 'error'],
});

if (process.env.NODE_ENV !== 'production') {
    global.prisma = prisma;
}

export default prisma;
