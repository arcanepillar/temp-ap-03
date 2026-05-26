/**
 * @module @arcane/content-client
 * Typed HTTP client for the Payload CMS REST API.
 *
 * Provides collection accessors (`find`, `findById`, `findBySlug`) and a
 * convenience `getAppContent` endpoint that returns all in-app content for
 * a given app slug in one request.
 *
 * Uses `fetch` directly so it works in Next.js App Router (where the native
 * fetch is enhanced with cache controls), Cloudflare Workers, and Node.js.
 * Pass `fetchOptions.next` to control ISR revalidation in Next.js.
 */

/**
 * Extends `RequestInit` with Next.js-specific cache controls.
 * Pass `next.revalidate` to enable ISR; `next.tags` for on-demand revalidation.
 */
export type ContentFetchOptions = RequestInit & {
  next?: {
    revalidate?: false | number
    tags?: string[]
  }
}

/**
 * Constructor options for `createContentClient`.
 *
 * `baseUrl` should point to the CMS origin without a trailing slash.
 * `token` is a Payload API key or JWT for authenticated requests.
 * `timeoutMs` defaults to 5000 ms; set higher for large document fetches.
 */
export type ContentClientOptions = {
  baseUrl: string
  fetchOptions?: ContentFetchOptions
  timeoutMs?: number
  token?: string
}

/**
 * A single query filter value accepted by Payload's REST `where` clause.
 * Supports nested objects (for Payload operators like `{ equals: 'foo' }`)
 * and arrays for IN-style queries.
 */
export type QueryValue =
  | boolean
  | null
  | number
  | QueryValue[]
  | string
  | undefined
  | { [key: string]: QueryValue }

/** Options accepted by collection `find` and `findBySlug` methods. */
export type QueryOptions = {
  depth?: number
  fetchOptions?: ContentFetchOptions
  limit?: number
  page?: number
  sort?: string | string[]
  where?: Record<string, QueryValue>
}

/** Standard Payload CMS paginated response envelope. */
export type PayloadPaginatedResponse<T> = {
  docs: T[]
  hasNextPage?: boolean
  hasPrevPage?: boolean
  limit: number
  nextPage?: null | number
  page?: number
  pagingCounter?: number
  prevPage?: null | number
  totalDocs: number
  totalPages: number
}

/** Draft/published workflow status as stored in Payload. */
export type PublishStatus = 'draft' | 'published'

/** SEO metadata block attached to publishable documents. */
export type SEO = {
  description?: string | null
  image?: Media | number | string | null
  noIndex?: boolean | null
  title?: string | null
}

/** Base shape for all CMS collection documents. */
export type CMSDocument = {
  createdAt?: string
  id: number | string
  updatedAt?: string
}

/** Extends `CMSDocument` with publish workflow fields. */
export type PublishedDocument = CMSDocument & {
  publishedAt?: string | null
  status?: PublishStatus
}

/** A media file uploaded to the CMS. `url` is the CDN-served public URL. */
export type Media = CMSDocument & {
  alt: string
  filename?: string
  filesize?: number
  height?: number
  mimeType?: string
  url?: string
  width?: number
}

/** A product record in the CMS `apps` collection. */
export type App = PublishedDocument & {
  docsUrl?: string | null
  name: string
  seo?: SEO
  slug: string
  summary?: string | null
  supportUrl?: string | null
}

/** A taxonomy record (category or tag) used to organise blog posts and docs. */
export type Taxonomy = CMSDocument & {
  description?: string | null
  name: string
  slug: string
}

/** A blog post. `content` is Lexical rich-text from Payload; render with the appropriate Lexical renderer. */
export type Post = PublishedDocument & {
  author?: number | string | unknown
  category?: number | string | Taxonomy | null
  content: unknown
  coverImage?: Media | number | string | null
  excerpt?: string | null
  seo?: SEO
  slug: string
  tags?: Array<number | string | Taxonomy> | null
  title: string
}

/** A marketing or legal page. `content` is Lexical rich-text blocks. */
export type Page = PublishedDocument & {
  content: unknown[]
  pageType: 'home' | 'legal' | 'marketing' | 'product' | 'support'
  seo?: SEO
  slug: string
  title: string
}

/** A feature detail page scoped to a specific app. */
export type AppFeaturePage = PublishedDocument & {
  app: App | number | string
  content: unknown[]
  coverImage?: Media | number | string | null
  featureCategory?: string | null
  order?: number | null
  seo?: SEO
  slug: string
  summary?: string | null
  title: string
}

/** A documentation article scoped to an app or global. */
export type Doc = PublishedDocument & {
  appSlug?: string | null
  content: unknown
  order?: number | null
  section: string
  seo?: SEO
  slug: string
  title: string
}

/** A step-by-step guide article. `difficulty` drives UI badging and filtering. */
export type Guide = PublishedDocument & {
  appSlug?: string | null
  content: unknown
  difficulty: 'advanced' | 'beginner' | 'intermediate'
  estimatedTime?: string | null
  seo?: SEO
  slug: string
  title: string
}

/**
 * An in-app announcement banner for a specific placement (e.g. dashboard header).
 * `tone` maps to the visual variant displayed to merchants.
 */
export type AppBanner = CMSDocument & {
  campaignKey?: string | null
  ctaLabel?: string | null
  href?: string | null
  message: string
  placement: string
  priority?: number | null
  title: string
  tone: 'critical' | 'info' | 'success' | 'warning'
}

/** A time-bounded promotional card surfaced inside embedded app UIs. */
export type AppPromotion = CMSDocument & {
  campaignKey?: string | null
  ctaLabel?: string | null
  description: string
  endsAt?: string | null
  href?: string | null
  priority?: number | null
  startsAt?: string | null
  title: string
}

/**
 * The full in-app content payload returned by the `/app-content/:slug` endpoint.
 *
 * Fetched once per app load and cached at the edge. Contains everything the
 * embedded app needs to render banners, promotions, and onboarding state
 * without making individual collection requests.
 */
export type AppContentResponse = {
  announcements: unknown[]
  app: Pick<App, 'docsUrl' | 'id' | 'name' | 'slug' | 'status' | 'summary' | 'supportUrl'>
  banners: AppBanner[]
  changelog: unknown[]
  faqs: unknown[]
  featureFlags: Record<string, boolean>
  onboardingSteps: unknown[]
  promotions: AppPromotion[]
  supportLinks: unknown[]
}

/**
 * Typed HTTP error thrown when a CMS request fails.
 *
 * `status` is the HTTP response code. `body` is the raw response text, which
 * may contain Payload error details useful for debugging.
 */
export class ContentClientError extends Error {
  body: unknown
  status: number

  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.name = 'ContentClientError'
    this.status = status
    this.body = body
  }
}

/** Accessor methods for a single Payload CMS collection. */
type CollectionClient<T extends CMSDocument> = {
  find: (options?: QueryOptions) => Promise<PayloadPaginatedResponse<T>>
  findById: (id: number | string, options?: QueryOptions) => Promise<T>
  findBySlug: (slug: string, options?: QueryOptions) => Promise<null | T>
}

/**
 * The full content client interface.
 *
 * One property per CMS collection, plus `getAppContent` for the aggregated
 * in-app content endpoint.
 */
export type ContentClient = {
  appFeaturePages: CollectionClient<AppFeaturePage>
  apps: CollectionClient<App>
  docs: CollectionClient<Doc>
  getAppContent: (
    appSlug: string,
    options?: {
      fallback?: AppContentResponse
      fetchOptions?: ContentFetchOptions
    },
  ) => Promise<AppContentResponse | null>
  guides: CollectionClient<Guide>
  media: CollectionClient<Media>
  pages: CollectionClient<Page>
  posts: CollectionClient<Post>
  tags: CollectionClient<Taxonomy>
  categories: CollectionClient<Taxonomy>
}

/** Removes trailing slashes from a URL so path concatenation is safe. */
const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '')

/**
 * Recursively appends a `QueryValue` to a `URLSearchParams` instance using
 * Payload's bracket notation (`where[status][equals]=active`).
 *
 * Arrays become indexed keys (`where[tags][0]=foo`), objects recurse with
 * bracket-wrapped child keys. Null and undefined values are skipped.
 */
const appendQuery = (params: URLSearchParams, key: string, value: QueryValue): void => {
  if (value === undefined || value === null) {
    return
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => appendQuery(params, `${key}[${index}]`, item))
    return
  }

  if (typeof value === 'object') {
    Object.entries(value).forEach(([childKey, childValue]) => {
      appendQuery(params, `${key}[${childKey}]`, childValue)
    })
    return
  }

  params.append(key, String(value))
}

/**
 * Converts `QueryOptions` into a `URLSearchParams` for the Payload REST API.
 *
 * Handles the standard Payload query parameters (`limit`, `page`, `depth`,
 * `sort`) and delegates `where` clauses to `appendQuery` for nested encoding.
 */
const buildSearchParams = (options?: QueryOptions): URLSearchParams => {
  const params = new URLSearchParams()

  if (!options) {
    return params
  }

  if (typeof options.limit === 'number') {
    params.set('limit', String(options.limit))
  }

  if (typeof options.page === 'number') {
    params.set('page', String(options.page))
  }

  if (typeof options.depth === 'number') {
    params.set('depth', String(options.depth))
  }

  if (options.sort) {
    params.set('sort', Array.isArray(options.sort) ? options.sort.join(',') : options.sort)
  }

  if (options.where) {
    appendQuery(params, 'where', options.where)
  }

  return params
}

/**
 * Merges two `ContentFetchOptions` objects, combining their headers and
 * Next.js `next` cache directives with override precedence.
 *
 * Headers from `override` win; `next` fields are shallowly merged so callers
 * can provide per-request `revalidate` without losing client-level `tags`.
 */
const mergeFetchOptions = (
  base?: ContentFetchOptions,
  override?: ContentFetchOptions,
): ContentFetchOptions => {
  const headers = new Headers(base?.headers)

  new Headers(override?.headers).forEach((value, key) => {
    headers.set(key, value)
  })

  return {
    ...base,
    ...override,
    headers,
    next: {
      ...(base?.next ?? {}),
      ...(override?.next ?? {}),
    },
  }
}

/**
 * Creates a typed CMS client bound to the given base URL and options.
 *
 * The client enforces a request timeout (default 5 s) via `AbortController`
 * and throws `ContentClientError` on non-OK HTTP responses. Soft-fail mode
 * (used by `getAppContent`) returns the provided `fallback` instead of throwing,
 * so a CMS outage does not break embedded app rendering.
 */
export function createContentClient(options: ContentClientOptions): ContentClient {
  const baseUrl = trimTrailingSlash(options.baseUrl)

  /**
   * Core HTTP request helper shared by all collection accessors.
   *
   * `softFail: true` suppresses `ContentClientError` and returns `fallback ?? null`,
   * used for optional content (banners, promotions) that should not hard-fail the page.
   */
  const request = async <T>(
    path: string,
    queryOptions?: QueryOptions,
    requestOptions?: {
      fallback?: T
      softFail?: boolean
    },
  ): Promise<T | null> => {
    const params = buildSearchParams(queryOptions)
    const url = new URL(`${baseUrl}${path}`)

    params.forEach((value, key) => {
      url.searchParams.append(key, value)
    })

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 5000)
    const fetchOptions = mergeFetchOptions(options.fetchOptions, queryOptions?.fetchOptions)
    const headers = new Headers(fetchOptions.headers)

    headers.set('Accept', 'application/json')

    if (options.token) {
      headers.set('Authorization', `Bearer ${options.token}`)
    }

    try {
      const response = await fetch(url, {
        ...fetchOptions,
        headers,
        signal: controller.signal,
      } as RequestInit)

      if (!response.ok) {
        const body = await response.text()

        if (requestOptions?.softFail) {
          return requestOptions.fallback ?? null
        }

        throw new ContentClientError(
          `CMS request failed with status ${response.status}`,
          response.status,
          body,
        )
      }

      return (await response.json()) as T
    } catch (error) {
      if (requestOptions?.softFail) {
        return requestOptions.fallback ?? null
      }

      throw error
    } finally {
      clearTimeout(timeout)
    }
  }

  /**
   * Returns the standard three-method accessor for a Payload collection slug.
   *
   * `findBySlug` adds a `where[slug][equals]` filter and limits to 1 result,
   * returning the first document or `null` — consistent with the expectation that
   * slugs are unique within a collection.
   */
  const createCollectionClient = <T extends CMSDocument>(slug: string): CollectionClient<T> => ({
    find: async (queryOptions) =>
      (await request<PayloadPaginatedResponse<T>>(
        `/api/${slug}`,
        queryOptions,
      )) as PayloadPaginatedResponse<T>,
    findById: async (id, queryOptions) =>
      (await request<T>(`/api/${slug}/${id}`, queryOptions)) as T,
    findBySlug: async (slugValue, queryOptions) => {
      const result = (await request<PayloadPaginatedResponse<T>>(`/api/${slug}`, {
        ...queryOptions,
        limit: 1,
        where: {
          ...(queryOptions?.where ?? {}),
          slug: {
            equals: slugValue,
          },
        },
      })) as PayloadPaginatedResponse<T>

      return result.docs[0] ?? null
    },
  })

  return {
    appFeaturePages: createCollectionClient<AppFeaturePage>('appFeaturePages'),
    apps: createCollectionClient<App>('apps'),
    categories: createCollectionClient<Taxonomy>('categories'),
    docs: createCollectionClient<Doc>('docs'),
    getAppContent: (appSlug, getOptions) =>
      request<AppContentResponse>(
        `/app-content/${encodeURIComponent(appSlug)}`,
        {
          fetchOptions: getOptions?.fetchOptions,
        },
        {
          fallback: getOptions?.fallback,
          softFail: true,
        },
      ),
    guides: createCollectionClient<Guide>('guides'),
    media: createCollectionClient<Media>('media'),
    pages: createCollectionClient<Page>('pages'),
    posts: createCollectionClient<Post>('posts'),
    tags: createCollectionClient<Taxonomy>('tags'),
  }
}

/**
 * Convenience wrapper that creates a one-off client and fetches app content.
 *
 * Use this in RSC page components where you only need `getAppContent` and
 * do not want to manage a persistent client instance.
 */
export async function getAppContent(
  appSlug: string,
  options: ContentClientOptions & {
    fallback?: AppContentResponse
  },
): Promise<AppContentResponse | null> {
  return createContentClient(options).getAppContent(appSlug, {
    fallback: options.fallback,
  })
}
