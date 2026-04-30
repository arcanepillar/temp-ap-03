import type { CollectionConfig } from 'payload'

import { authenticated, firstUserOrAuthenticated } from '../access/authenticated'

export const Users: CollectionConfig = {
  slug: 'users',
  access: {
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
