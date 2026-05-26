/**
 * @module app-content/[appSlug]/route
 *
 * Public aggregation endpoint that returns all dashboard content for a single
 * BigCommerce app in one HTTP response.
 *
 * Consumed by `@arcane/content-client` inside each embedded app at startup so
 * the app can hydrate banners, announcements, FAQs, promotions, support links,
 * onboarding steps, changelog entries, and feature flags without making seven
 * separate API calls.
 *
 * Access is intentionally read-only and respects Payload's `publishedOrAuthenticated`
 * rule — only published documents are returned for unauthenticated requests. The
 * route does NOT require a Payload session, making it safe to call from a client-side
 * BigCommerce embedded app.
 *
 * Cache-Control header: `s-maxage=300, stale-while-revalidate=3600` so CDN/Railway
 * caches the response for 5 minutes and serves stale data for up to an hour while
 * revalidating in the background. This dramatically reduces cold DB reads.
 */
import configPromise from '@payload-config'
import { getPayload } from 'payload'

type RouteContext = {
  params: Promise<{
    appSlug: string
  }>
}

/** Minimal type alias for documents returned by Payload's find() — always a plain object. */
type PublicRecord = Record<string, unknown>

/** Cache-Control header applied to all responses from this route. */
const cacheHeaders = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
}

/**
 * Maps each app-content key in the response shape to its Payload collection slug
 * and the default sort order. Kept as a const so TypeScript narrows the union
 * and the map is never accidentally mutated at runtime.
 */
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

/**
 * Removes Payload system fields (`app`, `createdAt`, `updatedAt`, `publishedAt`,
 * `status`) from a document before it is sent to an embedded app.
 *
 * These fields are internal CMS metadata. Exposing them in the public response
 * would leak implementation details and increase payload size unnecessarily.
 */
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

/**
 * Projects an `apps` document down to the safe public subset.
 *
 * The full Payload `apps` document may contain SEO fields and internal metadata
 * that embedded apps do not need. This allowlist projection ensures the shape
 * of the `app` key in the response is stable and intentional.
 */
const toPublicApp = (doc: PublicRecord): PublicRecord => ({
  docsUrl: doc.docsUrl,
  id: doc.id,
  name: doc.name,
  slug: doc.slug,
  status: doc.status,
  summary: doc.summary,
  supportUrl: doc.supportUrl,
})

/**
 * GET /app-content/[appSlug]
 *
 * Looks up the app by slug, then fetches all app-content sub-collections in
 * parallel via `Promise.all`. Feature flags are fetched separately because they
 * are reduced into a `{ key: boolean }` dictionary rather than a document array.
 *
 * Returns 404 (with cache headers) when the app slug is unknown, so CDN layers
 * can cache the 404 response and avoid hammering the DB on invalid slugs.
 */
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

  // Fetch all app-content collections in parallel — each is independent, so
  // sequential fetching would only multiply latency.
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

  // Reduce feature flag documents to a { [key]: boolean } dictionary.
  // The key field is free-form text set by editors; guard against non-strings.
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
