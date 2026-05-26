import config from '@/payload.config'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPayload, type Payload, type Where } from 'payload'

import { GET as getAppContent } from '../../src/app/app-content/[appSlug]/route'

let payload: Payload
const suffix = `${Date.now()}`
const publishedAt = new Date().toISOString()

const richText = {
  root: {
    children: [
      {
        children: [
          {
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            text: 'Test content',
            type: 'text',
            version: 1,
          },
        ],
        direction: 'ltr' as const,
        format: '' as const,
        indent: 0,
        type: 'paragraph',
        version: 1,
      },
    ],
    direction: 'ltr' as const,
    format: '' as const,
    indent: 0,
    type: 'root',
    version: 1,
  },
}

const publishedFields = {
  publishedAt,
  status: 'published' as const,
}

const deleteWhere = async (collection: string, where: Where) => {
  await payload.delete({
    collection: collection as never,
    overrideAccess: true,
    where,
  })
}

describe('CMS API', () => {
  beforeAll(async () => {
    const payloadConfig = await config
    payload = await getPayload({ config: payloadConfig })
  })

  afterAll(async () => {
    if (!payload) {
      return
    }

    await deleteWhere('banners', { title: { contains: suffix } })
    await deleteWhere('supportLinks', { label: { contains: suffix } })
    await deleteWhere('featureFlags', { key: { contains: suffix } })
    await deleteWhere('apps', { slug: { contains: suffix } })
    await deleteWhere('posts', { slug: { contains: suffix } })
    await deleteWhere('pages', { slug: { contains: suffix } })
    await deleteWhere('docs', { slug: { contains: suffix } })
    await deleteWhere('guides', { slug: { contains: suffix } })
    await deleteWhere('users', { email: { contains: suffix } })
  })

  it('allows public reads for published core content and hides drafts', async () => {
    const postSlug = `published-post-${suffix}`
    const draftPostSlug = `draft-post-${suffix}`
    const pageSlug = `published-page-${suffix}`
    const docSlug = `published-doc-${suffix}`
    const guideSlug = `published-guide-${suffix}`

    await payload.create({
      collection: 'posts',
      data: {
        ...publishedFields,
        content: richText,
        slug: postSlug,
        title: `Published Post ${suffix}`,
      },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'posts',
      data: {
        content: richText,
        slug: draftPostSlug,
        status: 'draft',
        title: `Draft Post ${suffix}`,
      },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'pages',
      data: {
        ...publishedFields,
        content: [
          {
            blockType: 'richText',
            content: richText,
          },
        ],
        pageType: 'marketing',
        slug: pageSlug,
        title: `Published Page ${suffix}`,
      },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'docs',
      data: {
        ...publishedFields,
        content: richText,
        section: 'Testing',
        slug: docSlug,
        title: `Published Doc ${suffix}`,
      },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'guides',
      data: {
        ...publishedFields,
        content: richText,
        difficulty: 'beginner',
        slug: guideSlug,
        title: `Published Guide ${suffix}`,
      },
      overrideAccess: true,
    })

    const posts = await payload.find({
      collection: 'posts',
      overrideAccess: false,
      where: {
        slug: {
          contains: suffix,
        },
      },
    })
    const pages = await payload.find({
      collection: 'pages',
      overrideAccess: false,
      where: {
        slug: {
          equals: pageSlug,
        },
      },
    })
    const docs = await payload.find({
      collection: 'docs',
      overrideAccess: false,
      where: {
        slug: {
          equals: docSlug,
        },
      },
    })
    const guides = await payload.find({
      collection: 'guides',
      overrideAccess: false,
      where: {
        slug: {
          equals: guideSlug,
        },
      },
    })

    expect(posts.docs.map((post) => post.slug)).toContain(postSlug)
    expect(posts.docs.map((post) => post.slug)).not.toContain(draftPostSlug)
    expect(pages.docs[0]?.slug).toBe(pageSlug)
    expect(docs.docs[0]?.slug).toBe(docSlug)
    expect(guides.docs[0]?.slug).toBe(guideSlug)
  })

  it('denies anonymous writes and allows authenticated admin writes', async () => {
    await expect(
      payload.create({
        collection: 'posts',
        data: {
          content: richText,
          slug: `anonymous-post-${suffix}`,
          status: 'draft' as const,
          title: `Anonymous Post ${suffix}`,
        },
        overrideAccess: false,
      }),
    ).rejects.toBeDefined()

    const admin = await payload.create({
      collection: 'users',
      data: {
        email: `admin-${suffix}@example.com`,
        password: 'test-password',
      },
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        ...publishedFields,
        content: richText,
        slug: `admin-post-${suffix}`,
        title: `Admin Post ${suffix}`,
      },
      overrideAccess: false,
      user: admin,
    })
    const updated = await payload.update({
      collection: 'posts',
      data: {
        title: `Updated Admin Post ${suffix}`,
      },
      id: post.id,
      overrideAccess: false,
      user: admin,
    })

    expect(updated.title).toBe(`Updated Admin Post ${suffix}`)

    await expect(
      payload.delete({
        collection: 'posts',
        id: post.id,
        overrideAccess: false,
        user: admin,
      }),
    ).resolves.toBeDefined()
  })

  it('returns safe aggregate app content with cache headers', async () => {
    const appSlug = `widgets-${suffix}`
    const app = await payload.create({
      collection: 'apps',
      data: {
        ...publishedFields,
        docsUrl: 'https://example.com/docs',
        name: `Widgets ${suffix}`,
        slug: appSlug,
        summary: 'Widget template library',
        supportUrl: 'https://example.com/support',
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'banners',
      data: {
        ...publishedFields,
        app: app.id,
        message: 'Dashboard banner',
        placement: 'dashboard',
        title: `Banner ${suffix}`,
        tone: 'info' as const,
      },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'supportLinks',
      data: {
        ...publishedFields,
        app: app.id,
        href: 'https://example.com/help',
        label: `Help ${suffix}`,
      },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'featureFlags',
      data: {
        ...publishedFields,
        app: app.id,
        enabled: true,
        key: `beta_${suffix}`,
      },
      overrideAccess: true,
    })

    const response = await getAppContent(new Request(`http://localhost/app-content/${appSlug}`), {
      params: Promise.resolve({
        appSlug,
      }),
    })
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe(
      'public, s-maxage=300, stale-while-revalidate=3600',
    )
    expect(body.app).toMatchObject({
      name: `Widgets ${suffix}`,
      slug: appSlug,
    })
    expect(body.banners[0]).toMatchObject({
      message: 'Dashboard banner',
      title: `Banner ${suffix}`,
    })
    expect(body.banners[0]).not.toHaveProperty('status')
    expect(body.supportLinks[0]).toMatchObject({
      href: 'https://example.com/help',
      label: `Help ${suffix}`,
    })
    expect(body.featureFlags[`beta_${suffix}`]).toBe(true)
  })

  it('returns 404 for unknown app content slugs', async () => {
    const response = await getAppContent(
      new Request(`http://localhost/app-content/missing-${suffix}`),
      {
        params: Promise.resolve({
          appSlug: `missing-${suffix}`,
        }),
      },
    )

    expect(response.status).toBe(404)
    expect(response.headers.get('Cache-Control')).toBe(
      'public, s-maxage=300, stale-while-revalidate=3600',
    )
  })
})
