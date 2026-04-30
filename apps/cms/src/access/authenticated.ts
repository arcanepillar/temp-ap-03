import type { Access } from 'payload'

export const authenticated: Access = ({ req }) => Boolean(req.user)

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

export const publicRead: Access = () => true

export const firstUserOrAuthenticated: Access = async ({ req }) => {
  if (req.user) {
    return true
  }

  const users = await req.payload.count({
    collection: 'users',
    overrideAccess: true,
  })

  return users.totalDocs === 0
}
