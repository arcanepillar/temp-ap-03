/**
 * @module types/db
 *
 * Database abstraction interface types for the Widget Creator app. The `Db` interface
 * mirrors the contract expected by `@arcane/bigcommerce-auth` so the auth package can
 * call persistence helpers without depending on Prisma directly.
 */
import { SessionProps } from './index';

/** Minimal store record used by auth helpers. */
export interface StoreData {
    accessToken?: string;
    scope?: string;
    storeHash: string;
}

/** Minimal user record used by auth helpers. */
export interface UserData {
    email: string;
    username?: string;
}

/**
 * Persistence abstraction interface implemented by `lib/db.ts`. All methods are called
 * by the `@arcane/bigcommerce-auth` shared package during install, load, uninstall, and
 * user-removal OAuth callbacks. Keeping this interface stable allows the auth package to
 * stay decoupled from the specific ORM used by each app.
 */
export interface Db {
    hasStoreUser(storeHash: string, userId: string): Promise<boolean> | boolean;
    setUser(session: SessionProps): Promise<void>;
    setStore(session: SessionProps): Promise<void>;
    setStoreUser(session: SessionProps): Promise<void>;
    getStoreToken(storeId: string): Promise<string | null>;
    deleteUser(session: SessionProps): Promise<void>;
    revokeStore(session: SessionProps): Promise<void>;
}
