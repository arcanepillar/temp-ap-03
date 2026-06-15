/**
 * @module auth-db
 * BigCommerce auth persistence adapter for Canvas V2. It matches the shared
 * auth package contract while keeping tokens encrypted and server-only.
 */
import type { BigCommerceAuthDbAdapter, BigCommerceSessionProps, BigCommerceUser } from '@arcane/bigcommerce-auth';
import type { PrismaClient } from '@/lib/generated/prisma/client';
import { getOptionalPrismaClient } from './prisma';
import { decryptStoredAccessToken, encryptStoreAccessToken } from './store-tokens';

export interface CanvasAuthUser extends BigCommerceUser {
  id: number | string;
}

export interface CanvasAuthSession extends BigCommerceSessionProps<CanvasAuthUser> {
  channel_id?: number | string;
  store_hash?: string;
  url?: string;
}

const memoryStores = new Map<string, {
  accessToken: string | null;
  adminId: number | null;
  scope: string | null;
  uninstalledAt: Date | null;
}>();
const memoryStoreUsers = new Map<string, { isAdmin: boolean; storeHash: string; userId: number }>();

/** Extracts the canonical BC store hash from OAuth and signed-payload sessions. */
export function getStoreHashFromAuthSession(session: Pick<CanvasAuthSession, 'context' | 'store_hash' | 'sub'>): string {
  if (session.store_hash) return session.store_hash;

  const contextString = String(session.context ?? session.sub ?? '');
  return contextString.split('/')[1] || '';
}

/** Coerces BC user ids to the integer shape used by the app-local schema. */
function getNumericUserId(userId: number | string | undefined): number | null {
  const numeric = Number(userId);
  return Number.isInteger(numeric) ? numeric : null;
}

/** In-memory auth adapter used when Canvas V2 runs without DATABASE_URL. */
export class MemoryCanvasAuthDbAdapter implements BigCommerceAuthDbAdapter<CanvasAuthUser, CanvasAuthSession> {
  async deleteUser(session: CanvasAuthSession): Promise<void> {
    const storeHash = getStoreHashFromAuthSession(session);
    const userId = getNumericUserId(session.user?.id);
    if (!storeHash || userId === null) return;

    memoryStoreUsers.delete(`${storeHash}:${userId}`);
  }

  async getStoreToken(storeHash: string): Promise<string | null> {
    return decryptStoredAccessToken(memoryStores.get(storeHash)?.accessToken);
  }

  async hasStoreUser(storeHash: string, userId: string): Promise<boolean> {
    return memoryStoreUsers.has(`${storeHash}:${Number(userId)}`);
  }

  async revokeStore(session: CanvasAuthSession): Promise<void> {
    const storeHash = getStoreHashFromAuthSession(session);
    if (!storeHash) return;

    const existing = memoryStores.get(storeHash);
    memoryStores.set(storeHash, {
      accessToken: null,
      adminId: null,
      scope: null,
      uninstalledAt: new Date(),
      ...existing,
    });
    for (const key of memoryStoreUsers.keys()) {
      if (key.startsWith(`${storeHash}:`)) memoryStoreUsers.delete(key);
    }
  }

  async setStore(session: CanvasAuthSession): Promise<void> {
    const storeHash = getStoreHashFromAuthSession(session);
    if (!storeHash) return;

    const adminId = getNumericUserId(session.owner?.id ?? (session.access_token ? session.user?.id : undefined));
    const existing = memoryStores.get(storeHash);
    memoryStores.set(storeHash, {
      accessToken: session.access_token !== undefined ? encryptStoreAccessToken(session.access_token) : existing?.accessToken ?? null,
      adminId: adminId ?? existing?.adminId ?? null,
      scope: session.scope ?? existing?.scope ?? null,
      uninstalledAt: null,
    });
  }

  async setStoreUser(session: CanvasAuthSession): Promise<void> {
    const storeHash = getStoreHashFromAuthSession(session);
    const userId = getNumericUserId(session.user?.id);
    if (!storeHash || userId === null) return;

    const key = `${storeHash}:${userId}`;
    const existing = memoryStoreUsers.get(key);
    const isAdmin = Boolean(session.access_token) || session.owner?.id === session.user.id;
    memoryStoreUsers.set(key, {
      isAdmin: existing?.isAdmin || isAdmin,
      storeHash,
      userId,
    });
  }

  async setUser(_session: CanvasAuthSession): Promise<void> {
    // Canvas V2 only needs store-user membership locally; BC owns full user profiles.
  }
}

/** Prisma auth adapter for deployed Canvas V2 installs. */
export class PrismaCanvasAuthDbAdapter implements BigCommerceAuthDbAdapter<CanvasAuthUser, CanvasAuthSession> {
  constructor(private readonly prisma: PrismaClient) {}

  async deleteUser(session: CanvasAuthSession): Promise<void> {
    const storeHash = getStoreHashFromAuthSession(session);
    const userId = getNumericUserId(session.user?.id);
    if (!storeHash || userId === null) return;

    await this.prisma.storeUser.deleteMany({ where: { storeHash, userId } });
  }

  async getStoreToken(storeHash: string): Promise<string | null> {
    const store = await this.prisma.store.findUnique({
      select: { accessToken: true },
      where: { storeHash },
    });

    return decryptStoredAccessToken(store?.accessToken);
  }

  async hasStoreUser(storeHash: string, userId: string): Promise<boolean> {
    const numericUserId = getNumericUserId(userId);
    if (!storeHash || numericUserId === null) return false;

    const storeUser = await this.prisma.storeUser.findUnique({
      select: { id: true },
      where: {
        userId_storeHash: {
          storeHash,
          userId: numericUserId,
        },
      },
    });

    return Boolean(storeUser);
  }

  async revokeStore(session: CanvasAuthSession): Promise<void> {
    const storeHash = getStoreHashFromAuthSession(session);
    if (!storeHash) return;

    await this.prisma.$transaction([
      this.prisma.store.updateMany({
        data: {
          accessToken: null,
          adminId: null,
          scope: null,
          uninstalledAt: new Date(),
        },
        where: { storeHash },
      }),
      this.prisma.storeUser.deleteMany({ where: { storeHash } }),
    ]);
  }

  async setStore(session: CanvasAuthSession): Promise<void> {
    const storeHash = getStoreHashFromAuthSession(session);
    if (!storeHash) return;

    const adminId = getNumericUserId(session.owner?.id ?? (session.access_token ? session.user?.id : undefined));
    const encryptedAccessToken = session.access_token !== undefined ? encryptStoreAccessToken(session.access_token) : undefined;
    await this.prisma.store.upsert({
      create: {
        accessToken: encryptedAccessToken ?? null,
        adminId,
        scope: session.scope ?? null,
        storeHash,
        uninstalledAt: null,
      },
      update: {
        ...(adminId !== null ? { adminId } : {}),
        ...(encryptedAccessToken !== undefined ? { accessToken: encryptedAccessToken } : {}),
        ...(session.scope !== undefined ? { scope: session.scope } : {}),
        uninstalledAt: null,
      },
      where: { storeHash },
    });
  }

  async setStoreUser(session: CanvasAuthSession): Promise<void> {
    const storeHash = getStoreHashFromAuthSession(session);
    const userId = getNumericUserId(session.user?.id);
    if (!storeHash || userId === null) return;

    const existing = await this.prisma.storeUser.findUnique({
      where: { userId_storeHash: { storeHash, userId } },
    });
    const isAdmin = Boolean(session.access_token) || session.owner?.id === session.user.id;
    if (!existing) {
      await this.prisma.storeUser.create({ data: { isAdmin, storeHash, userId } });
      return;
    }

    if (isAdmin && !existing.isAdmin) {
      await this.prisma.storeUser.update({
        data: { isAdmin: true },
        where: { userId_storeHash: { storeHash, userId } },
      });
    }
  }

  async setUser(_session: CanvasAuthSession): Promise<void> {
    // Canvas V2 intentionally does not duplicate BigCommerce user profiles.
  }
}

/** Returns the active BigCommerce auth DB adapter. */
export function getCanvasAuthDbAdapter(): BigCommerceAuthDbAdapter<CanvasAuthUser, CanvasAuthSession> {
  const prisma = getOptionalPrismaClient();
  return prisma ? new PrismaCanvasAuthDbAdapter(prisma) : new MemoryCanvasAuthDbAdapter();
}
