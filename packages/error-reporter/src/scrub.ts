/**
 * Minimal shape of a Sentry event that we need for scrubbing.
 * Avoids importing @sentry/core directly (not a stable public entry point).
 */
interface SentryEvent {
  request?: {
    headers?: Record<string, unknown>
    cookies?: Record<string, string> | string
    url?: string
    data?: unknown
  }
  user?: {
    email?: string
    ip_address?: string | null
    [key: string]: unknown
  }
}

/**
 * Header and field names whose values must be redacted before an event is sent to Sentry.
 *
 * Keys are stored lowercase so the lookup is case-insensitive (compare after `.toLowerCase()`).
 * The list covers: BC access tokens, JWT payloads, session cookies, DB credentials,
 * encryption keys, signed payloads, and any field that could identify a merchant user.
 *
 * When adding a new sensitive field, add its lowercase form here. The scrubber
 * walks the full header object recursively so nested fields are also caught.
 */
const SCRUB_KEYS = new Set([
  'authorization',
  'cookie',
  'access_token',
  'accesstoken',
  'accesstokenencrypted',
  'clientsecret',
  'jwt',
  'database_url',
  'token_encryption_key',
  'password',
  'secret',
  'signature',
  'bcsignedpayload',
  'owner_email',
  'owneremail',
  'store_url',
  'storeurl',
  'checkout_url',
  'checkouturl',
  'redirect_nonce',
  'redirectnonce',
])

/**
 * Recursively redacts values whose keys appear in `SCRUB_KEYS`.
 *
 * Shallow-copies the object so the original is not mutated. Nested objects
 * are recursed; arrays are left as-is (no array values are sensitive in the
 * Sentry event shape we deal with).
 */
function scrubObject(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (SCRUB_KEYS.has(key.toLowerCase())) {
      result[key] = '[REDACTED]'
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = scrubObject(value as Record<string, unknown>)
    } else {
      result[key] = value
    }
  }
  return result
}

/**
 * Sentry `beforeSend` hook that strips PII and secrets from events before transmission.
 *
 * Passed directly to `Sentry.init({ beforeSend: scrubEvent })` in Node and Next.js
 * server entry points. Not used in the browser entry point (`next-client.ts`) because
 * `sendDefaultPii: false` is sufficient there and browser events rarely contain headers.
 *
 * What is scrubbed:
 * - Request headers: all keys in `SCRUB_KEYS` → `'[REDACTED]'`.
 * - Cookies: entire cookie string → `'[REDACTED]'` (individual cookies are not parsed).
 * - Request body on auth/billing/uninstall routes → `'[REDACTED]'` (signed payloads, tokens).
 * - User email and IP address are removed entirely.
 *
 * Returns the modified event (never `null`) so the event is always sent to Sentry —
 * scrubbing does not suppress events.
 */
export function scrubEvent<T extends SentryEvent>(event: T): T | null {
  if (event.request) {
    if (event.request.headers) {
      event.request.headers = scrubObject(event.request.headers as Record<string, unknown>) as Record<string, string>
    }
    if (event.request.cookies) {
      // Redact the entire cookie string rather than parsing it to avoid re-encoding issues.
      event.request.cookies = '[REDACTED]' as unknown as Record<string, string>
    }
    // Scrub body on auth and billing routes
    if (event.request.url) {
      const url = event.request.url
      if (url.includes('/api/auth') || url.includes('/api/billing') || url.includes('/api/uninstall')) {
        event.request.data = '[REDACTED]'
      }
    }
  }
  if (event.user) {
    if ('email' in event.user) event.user.email = '[REDACTED]'
    if ('ip_address' in event.user) delete event.user.ip_address
  }
  return event
}
