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
 * Prisma client is cached on `global` during development so tsx watch-mode
 * does not open a new Postgres connection pool on every module reload.
 */
const prisma = global.prisma ?? new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
    log: ['warn', 'error'],
});

if (process.env.NODE_ENV !== 'production') {
    global.prisma = prisma;
}

export default prisma;
