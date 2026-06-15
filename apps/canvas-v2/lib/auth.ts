/**
 * @module auth
 * Canvas V2 BigCommerce OAuth/load/session adapter. This module is imported
 * lazily by routes so local fixture APIs can run without production auth envs.
 */
import { createBigCommerceAuth } from '@arcane/bigcommerce-auth';
import { APP_SESSION_COOKIE } from '@arcane/embed/core';
import { getCanvasAuthDbAdapter, type CanvasAuthSession, type CanvasAuthUser } from './auth-db';

let auth: ReturnType<typeof createBigCommerceAuth<CanvasAuthUser, CanvasAuthSession>> | null = null;

/** Returns the shared auth helper configured for the Canvas V2 app. */
function getCanvasAuth() {
  auth ??= createBigCommerceAuth<CanvasAuthUser, CanvasAuthSession>({
    db: getCanvasAuthDbAdapter(),
    sessionCookieName: APP_SESSION_COOKIE,
  });
  return auth;
}

export const encodePayload = (session: CanvasAuthSession) => getCanvasAuth().encodePayload(session);
export const getAppOrigin = () => getCanvasAuth().getAppOrigin();
export const getBCAuth = (query: Record<string, string | string[] | undefined>) => getCanvasAuth().getBCAuth(query);
export const getBCVerify = (query: Record<string, string | string[] | undefined>) => getCanvasAuth().getBCVerify(query);
export const getSessionFromRequest = (request: Request) => getCanvasAuth().getSessionFromRequest(request);
export const removeDataStore = (session: CanvasAuthSession) => getCanvasAuth().removeDataStore(session);
export const removeUserData = (session: CanvasAuthSession) => getCanvasAuth().removeUserData(session);
export const setSession = (session: CanvasAuthSession) => getCanvasAuth().setSession(session);
