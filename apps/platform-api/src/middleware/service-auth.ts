/**
 * @module service-auth
 * Service-token authentication middleware for the Platform API.
 *
 * The Platform API is only called by app backends (never from browsers), so
 * it uses static service tokens rather than per-user session cookies.
 *
 * Token hashes (SHA-256) are stored in the environment so that the raw token
 * value never lives on disk. Each consuming app (duplicator, widgets, etc.)
 * has its own token so compromised tokens can be revoked independently.
 *
 * Timing-safe comparison is used when matching hashes to prevent timing
 * oracle attacks that could otherwise reveal which hash prefixes match.
 */
import { createHash, timingSafeEqual } from 'node:crypto'

import type { MiddlewareHandler } from 'hono'

const bearerPrefix = 'Bearer '

/**
 * Hashes a plaintext service token with SHA-256 and returns the hex digest.
 *
 * This is the same algorithm used when provisioning tokens:
 * `printf '%s' "$TOKEN" | shasum -a 256 | awk '{print $1}'`
 *
 * @param token - The raw plaintext token to hash.
 */
export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

/**
 * Parses the comma-separated `PLATFORM_API_TOKEN_HASHES` environment variable
 * into an array of trimmed, non-empty hash strings.
 *
 * Returns an empty array when the value is absent or blank, causing all
 * authenticated requests to fail with 503 (service auth not configured).
 *
 * @param value - Raw comma-separated hash string from the environment.
 */
export function parseTokenHashes(value?: string) {
  if (!value) {
    return []
  }

  return value
    .split(',')
    .map((tokenHash) => tokenHash.trim())
    .filter(Boolean)
}

/**
 * Constant-time comparison of two hex-encoded SHA-256 digests.
 *
 * Node's `timingSafeEqual` requires equal-length Buffers. If lengths differ
 * (which indicates a format mismatch, not a valid token) we return false
 * immediately — no timing information about the candidate is leaked because
 * the length comparison is data-independent from the secret.
 *
 * @param candidate - Hash derived from the inbound `Authorization` header.
 * @param expected  - Known-good hash from the token allowlist.
 */
function hashMatches(candidate: string, expected: string) {
  const candidateBuffer = Buffer.from(candidate, 'hex')
  const expectedBuffer = Buffer.from(expected, 'hex')

  if (candidateBuffer.length !== expectedBuffer.length) {
    return false
  }

  return timingSafeEqual(candidateBuffer, expectedBuffer)
}

/**
 * Creates a Hono middleware that validates the `Authorization: Bearer` header
 * against the pre-computed token hash allowlist.
 *
 * Returns 503 when no hashes are configured (rather than 401) to distinguish
 * a misconfigured deployment from a legitimately rejected token.
 *
 * @param options.tokenHashes - Array of allowed SHA-256 hex hashes.
 */
export function createServiceAuthMiddleware(options: { tokenHashes: string[] }): MiddlewareHandler {
  return async (context, next) => {
    // 503 distinguishes "not configured" from "wrong token" (401). This
    // prevents silent pass-through in environments where the env var is missing.
    if (options.tokenHashes.length === 0) {
      return context.json({ error: 'service_auth_not_configured' }, 503)
    }

    const authorization = context.req.header('Authorization')

    if (!authorization?.startsWith(bearerPrefix)) {
      return context.json({ error: 'unauthorized' }, 401)
    }

    const token = authorization.slice(bearerPrefix.length).trim()
    const tokenHash = hashToken(token)
    // Allow any one of the registered hashes to match — supports key rotation
    // (add new hash, rotate secret, remove old hash) without downtime.
    const isAllowed = options.tokenHashes.some((expected) => hashMatches(tokenHash, expected))

    if (!isAllowed) {
      return context.json({ error: 'unauthorized' }, 401)
    }

    await next()
  }
}
