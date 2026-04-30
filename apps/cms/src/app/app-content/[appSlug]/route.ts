import configPromise from '@payload-config'
import { getPayload } from 'payload'

type RouteContext = {
  params: Promise<{
    appSlug: string
  }>
}

type PublicRecord = Record<string, unknown>

const cacheHeaders = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
}

const appContentCollections = {
  banners: {
    collection: 'banners',
    sort: '-priority',
  },
  announcements: {
    collection: 'announcements',
    sort: '-priority',
  },
  faqs: {
    collection: 'faqs',
    sort: 'order',
  },
  promotions: {
    collection: 'promotions',
    sort: '-priority',
  },
  supportLinks: {
    collection: 'supportLinks',
    sort: 'order',
  },
  onboardingSteps: {
    collection: 'onboardingSteps',
    sort: 'order',
  },
  changelog: {
    collection: 'changelog',
    sort: '-publishedAt',
  },
} as const

const stripSystemFields = (doc: PublicRecord): PublicRecord => {
  const {
    app: _app,
    createdAt: _createdAt,
    publishedAt: _publishedAt,
    status: _status,
    updatedAt: _updatedAt,
    ...safeDoc
  } = doc

  return safeDoc
}

const toPublicApp = (doc: PublicRecord): PublicRecord => ({
  docsUrl: doc.docsUrl,
  id: doc.id,
  name: doc.name,
  slug: doc.slug,
  status: doc.status,
  summary: doc.summary,
  supportUrl: doc.supportUrl,
})

export const GET = async (_request: Request, context: RouteContext) => {
  const { appSlug } = await context.params
  const payload = await getPayload({
    config: configPromise,
  })

  const apps = await payload.find({
    collection: 'apps',
    depth: 0,
    limit: 1,
    overrideAccess: false,
    where: {
      slug: {
        equals: appSlug,
      },
    },
  })

  const app = apps.docs[0]

  if (!app) {
    return Response.json(
      {
        error: 'App content not found',
      },
      {
        headers: cacheHeaders,
        status: 404,
      },
    )
  }

  const appId = app.id
  const entries = await Promise.all(
    Object.entries(appContentCollections).map(async ([key, config]) => {
      const result = await payload.find({
        collection: config.collection,
        depth: 0,
        limit: 100,
        overrideAccess: false,
        sort: config.sort,
        where: {
          app: {
            equals: appId,
          },
        },
      })

      return [
        key,
        result.docs.map((doc) => stripSystemFields(doc as unknown as PublicRecord)),
      ] as const
    }),
  )

  const featureFlagsResult = await payload.find({
    collection: 'featureFlags',
    depth: 0,
    limit: 100,
    overrideAccess: false,
    where: {
      app: {
        equals: appId,
      },
    },
  })

  const featureFlags = featureFlagsResult.docs.reduce<Record<string, boolean>>((acc, flag) => {
    if (typeof flag.key === 'string') {
      acc[flag.key] = Boolean(flag.enabled)
    }

    return acc
  }, {})

  return Response.json(
    {
      app: toPublicApp(app as unknown as PublicRecord),
      ...Object.fromEntries(entries),
      featureFlags,
    },
    {
      headers: cacheHeaders,
    },
  )
}
