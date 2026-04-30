import { afterEach, describe, expect, it, vi } from 'vitest'

import { ContentClientError, createContentClient, getAppContent } from './index'

const okResponse = (body: unknown): Response =>
  new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json',
    },
    status: 200,
  })

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createContentClient', () => {
  it('builds Payload REST query params', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      okResponse({
        docs: [],
        limit: 10,
        totalDocs: 0,
        totalPages: 0,
      }),
    )
    const client = createContentClient({
      baseUrl: 'https://cms.example.com/',
      fetchOptions: {
        next: {
          revalidate: 60,
          tags: ['cms-content'],
        },
      },
    })

    await client.posts.find({
      depth: 2,
      limit: 10,
      page: 3,
      sort: ['-publishedAt', 'title'],
      where: {
        status: {
          equals: 'published',
        },
      },
    })

    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit & {
      next?: {
        revalidate?: number
        tags?: string[]
      }
    }

    expect(url.href).toBe('https://cms.example.com/api/posts?limit=10&page=3&depth=2&sort=-publishedAt%2Ctitle&where%5Bstatus%5D%5Bequals%5D=published')
    expect(init.next).toEqual({
      revalidate: 60,
      tags: ['cms-content'],
    })
  })

  it('finds a document by slug', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      okResponse({
        docs: [{ id: 1, slug: 'about', title: 'About' }],
        limit: 1,
        totalDocs: 1,
        totalPages: 1,
      }),
    )
    const client = createContentClient({ baseUrl: 'https://cms.example.com' })

    const page = await client.pages.findBySlug('about')

    expect(page?.title).toBe('About')
  })

  it('queries app feature pages by related app and slug', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      okResponse({
        docs: [{ id: 2, slug: 'countdown-timer', title: 'Countdown Timer' }],
        limit: 1,
        totalDocs: 1,
        totalPages: 1,
      }),
    )
    const client = createContentClient({ baseUrl: 'https://cms.example.com' })

    const featurePage = await client.appFeaturePages.findBySlug('countdown-timer', {
      where: {
        app: {
          equals: 7,
        },
      },
    })
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))

    expect(featurePage?.title).toBe('Countdown Timer')
    expect(url.href).toBe(
      'https://cms.example.com/api/appFeaturePages?limit=1&where%5Bapp%5D%5Bequals%5D=7&where%5Bslug%5D%5Bequals%5D=countdown-timer',
    )
  })

  it('throws typed errors for failed collection requests', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Nope', {
        status: 500,
      }),
    )
    const client = createContentClient({ baseUrl: 'https://cms.example.com' })

    await expect(client.posts.find()).rejects.toMatchObject({
      body: 'Nope',
      status: 500,
    } satisfies Partial<ContentClientError>)
  })

  it('returns fallback app content on request failures', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Missing', {
        status: 404,
      }),
    )
    const fallback = {
      announcements: [],
      app: {
        id: 1,
        name: 'Widgets',
        slug: 'widgets',
      },
      banners: [],
      changelog: [],
      faqs: [],
      featureFlags: {},
      onboardingSteps: [],
      promotions: [],
      supportLinks: [],
    }

    await expect(
      getAppContent('widgets', {
        baseUrl: 'https://cms.example.com',
        fallback,
      }),
    ).resolves.toBe(fallback)
  })
})
