export type ContentFetchOptions = RequestInit & {
  next?: {
    revalidate?: false | number
    tags?: string[]
  }
}

export type ContentClientOptions = {
  baseUrl: string
  fetchOptions?: ContentFetchOptions
  timeoutMs?: number
  token?: string
}

export type QueryValue =
  | boolean
  | null
  | number
  | QueryValue[]
  | string
  | undefined
  | { [key: string]: QueryValue }

export type QueryOptions = {
  depth?: number
  fetchOptions?: ContentFetchOptions
  limit?: number
  page?: number
  sort?: string | string[]
  where?: Record<string, QueryValue>
}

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

export type PublishStatus = 'draft' | 'published'

export type SEO = {
  description?: string | null
  image?: Media | number | string | null
  noIndex?: boolean | null
  title?: string | null
}

export type CMSDocument = {
  createdAt?: string
  id: number | string
  updatedAt?: string
}

export type PublishedDocument = CMSDocument & {
  publishedAt?: string | null
  status?: PublishStatus
}

export type Media = CMSDocument & {
  alt: string
  filename?: string
  filesize?: number
  height?: number
  mimeType?: string
  url?: string
  width?: number
}

export type App = PublishedDocument & {
  docsUrl?: string | null
  name: string
  seo?: SEO
  slug: string
  summary?: string | null
  supportUrl?: string | null
}

export type Taxonomy = CMSDocument & {
  description?: string | null
  name: string
  slug: string
}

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

export type Page = PublishedDocument & {
  content: unknown[]
  pageType: 'home' | 'legal' | 'marketing' | 'product' | 'support'
  seo?: SEO
  slug: string
  title: string
}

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

export type Doc = PublishedDocument & {
  appSlug?: string | null
  content: unknown
  order?: number | null
  section: string
  seo?: SEO
  slug: string
  title: string
}

export type Guide = PublishedDocument & {
  appSlug?: string | null
  content: unknown
  difficulty: 'advanced' | 'beginner' | 'intermediate'
  estimatedTime?: string | null
  seo?: SEO
  slug: string
  title: string
}

export type AppContentResponse = {
  announcements: unknown[]
  app: Pick<App, 'docsUrl' | 'id' | 'name' | 'slug' | 'status' | 'summary' | 'supportUrl'>
  banners: unknown[]
  changelog: unknown[]
  faqs: unknown[]
  featureFlags: Record<string, boolean>
  onboardingSteps: unknown[]
  promotions: unknown[]
  supportLinks: unknown[]
}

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

type CollectionClient<T extends CMSDocument> = {
  find: (options?: QueryOptions) => Promise<PayloadPaginatedResponse<T>>
  findById: (id: number | string, options?: QueryOptions) => Promise<T>
  findBySlug: (slug: string, options?: QueryOptions) => Promise<null | T>
}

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

const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '')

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

export function createContentClient(options: ContentClientOptions): ContentClient {
  const baseUrl = trimTrailingSlash(options.baseUrl)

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
