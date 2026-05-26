/**
 * @module request-id
 * Hono middleware that propagates or generates a request ID on every request.
 *
 * The request ID is used to correlate structured log entries with a single
 * inbound request. If the upstream caller (e.g., another app backend) already
 * generated an `x-request-id` header, we reuse it so the ID is consistent
 * across service boundaries. Otherwise, a new UUID v4 is generated.
 */
import type { MiddlewareHandler } from 'hono'

// Augment Hono's context variable map so TypeScript knows `ctx.get('requestId')`
// returns a string — prevents unsafe `any` casts in route handlers.
declare module 'hono' {
  interface ContextVariableMap {
    requestId: string
  }
}

/**
 * Middleware that reads the `x-request-id` request header (if present) or
 * creates a fresh UUID, stores it in the Hono context, and echoes it back
 * in the response headers so callers can correlate logs.
 */
export const requestIdMiddleware: MiddlewareHandler = async (ctx, next) => {
  const requestId = ctx.req.header('x-request-id') ?? crypto.randomUUID()
  ctx.set('requestId', requestId)
  ctx.header('x-request-id', requestId)
  await next()
}
