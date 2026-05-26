/**
 * @module access/authenticated
 *
 * Reusable Payload access-control functions shared across collections.
 *
 * Payload evaluates these at query time. Returning `true` grants full access;
 * returning a Payload `Where` clause filters the result set — allowing partial,
 * row-level access rather than an all-or-nothing gate.
 *
 * These are the only access control primitives in the CMS. Every collection must
 * explicitly declare which of these it uses — default-open access is never acceptable.
 */
import type { Access } from 'payload'

/**
 * Grants access only to authenticated admin users.
 * Used for all write operations (create, update, delete) across every collection.
 */
export const authenticated: Access = ({ req }) => Boolean(req.user)

/**
 * Allows authenticated admins to see all documents (including drafts).
 * Public (unauthenticated) requests are restricted to documents whose `status`
 * field equals `'published'` — this is Payload's where-clause access pattern,
 * which filters at the DB query level rather than in application code.
 */
export const publishedOrAuthenticated: Access = ({ req }) => {
  if (req.user) {
    return true
  }

  return {
    status: {
      equals: 'published',
    },
  }
}

/**
 * Allows anyone (authenticated or not) to read.
 * Used for taxonomy collections (Categories, Tags) that have no draft state
 * and need to be fully public.
 */
export const publicRead: Access = () => true

/**
 * Allows creation when either the requester is already authenticated, or when
 * the `users` collection is empty (i.e. the very first account is being created).
 *
 * This prevents a chicken-and-egg problem on fresh installs: you need a user to
 * log in, but you need to be logged in to create a user. Payload has no built-in
 * open-signup, so we allow creation only while the table is still empty.
 *
 * `overrideAccess: true` is intentional — we need a raw count regardless of
 * the current request's auth state.
 */
export const firstUserOrAuthenticated: Access = async ({ req }) => {
  if (req.user) {
    return true
  }

  const users = await req.payload.count({
    collection: 'users',
    overrideAccess: true,
  })

  // Zero users means this is the bootstrap request — allow it through.
  return users.totalDocs === 0
}
