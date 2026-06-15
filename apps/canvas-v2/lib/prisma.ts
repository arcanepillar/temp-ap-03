/**
 * @module prisma
 * Optional Prisma client bootstrap for Canvas V2. Local scaffold routes and
 * tests must run without Postgres, while deployed Railway services should use
 * the same generated client and Pg adapter as the other BigCommerce apps.
 */
import { PrismaClient } from '@/lib/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

declare global {
  var canvasV2Prisma: PrismaClient | undefined;
}

/**
 * Returns a cached Prisma client only when database configuration exists.
 * Callers can use the null result to fall back to fixture-safe adapters.
 */
export function getOptionalPrismaClient(): PrismaClient | null {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return null;

  const prisma = globalThis.canvasV2Prisma ?? new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
    log: ['warn', 'error'],
  });

  if (process.env.NODE_ENV !== 'production') {
    globalThis.canvasV2Prisma = prisma;
  }

  return prisma;
}
