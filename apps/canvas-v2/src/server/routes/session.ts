/**
 * @module server/routes/session
 * Temporary session resolver for the Canvas V2 scaffold. Production auth will
 * plug into the same shape using `@arcane/bigcommerce-auth` and app-local DB
 * adapters, keeping route code independent from the auth implementation.
 */
import { getOptionalPrismaClient } from '@/lib/prisma';
import { isBigCommerceRuntimeMode } from '@/lib/runtime-mode';
import { decryptStoredAccessToken } from '@/lib/store-tokens';

export interface CanvasV2Session {
  accessToken: string | null;
  storeHash: string;
  userId: string;
}

/**
 * Resolves the current app session. BigCommerce runtime mode uses the signed
 * embedded session cookie/JWT; fixture mode keeps header/env fallbacks for
 * local tests that run without OAuth credentials.
 */
export async function getSessionFromRequest(request: Request): Promise<CanvasV2Session> {
  if (isBigCommerceRuntimeMode()) {
    const { getSessionFromRequest: getAuthenticatedSession } = await import('@/lib/auth');
    const session = await getAuthenticatedSession(request);

    return {
      accessToken: session.accessToken,
      storeHash: session.storeHash,
      userId: String(session.user.id),
    };
  }

  const storeHash = request.headers.get('x-canvas-dev-store-hash')
    ?? process.env.CANVAS_V2_DEV_STORE_HASH
    ?? 'devstore';
  const headerAccessToken = request.headers.get('x-canvas-dev-access-token');
  const envAccessToken = process.env.CANVAS_V2_DEV_ACCESS_TOKEN;
  const prisma = getOptionalPrismaClient();
  const store = prisma && !headerAccessToken && !envAccessToken ? await prisma.store.findUnique({
    select: { accessToken: true },
    where: { storeHash },
  }) : null;

  return {
    accessToken: headerAccessToken
      ?? envAccessToken
      ?? decryptStoredAccessToken(store?.accessToken)
      ?? null,
    storeHash,
    userId: request.headers.get('x-canvas-dev-user-id') ?? 'dev-user',
  };
}
