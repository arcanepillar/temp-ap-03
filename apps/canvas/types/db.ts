import type { SessionProps } from './auth';

/**
 * The interface `@arcane/bigcommerce-auth` requires from the app's persistence layer.
 * Canvas implements this in `lib/db.ts` using Prisma.
 */
export interface Db {
    deleteUser(session: SessionProps): Promise<void>;
    getStoreToken(storeHash: string): Promise<string | null>;
    hasStoreUser(storeHash: string, userId: number | string): Promise<boolean>;
    revokeStore(session: SessionProps): Promise<void>;
    setStore(session: SessionProps): Promise<void>;
    setStoreUser(session: SessionProps): Promise<void>;
    setUser(session: SessionProps): Promise<void>;
}
