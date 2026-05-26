/**
 * @module collections/Users
 *
 * Payload authentication users — the internal team members who manage CMS content.
 *
 * `auth: true` enables Payload's built-in email/password authentication for this
 * collection, including JWT session management and the `/api/users/login` endpoint
 * that the admin panel relies on.
 *
 * `create` uses `firstUserOrAuthenticated` to allow bootstrapping the first admin
 * account on a fresh deployment without requiring a pre-existing session.
 * After the first user exists, only authenticated admins can create more users —
 * there is no public signup flow.
 *
 * `read` is restricted to authenticated users because user emails are PII and
 * should not be visible to unauthenticated callers.
 */
import type { CollectionConfig } from 'payload'

import { authenticated, firstUserOrAuthenticated } from '../access/authenticated'

export const Users: CollectionConfig = {
  slug: 'users',
  access: {
    // Bootstrap-friendly: allows the first account to be created with no session.
    create: firstUserOrAuthenticated,
    delete: authenticated,
    read: authenticated,
    update: authenticated,
  },
  admin: {
    useAsTitle: 'email',
  },
  auth: true,
  fields: [
    // Email added by default
    // Add more fields as needed
  ],
}
