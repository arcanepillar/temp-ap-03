import type { App, AppFeaturePage, Doc, Guide, Page, Post } from '@arcane/content-client'
import type { MetadataRoute } from 'next'
import { absoluteUrl } from '@/lib/site'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

export const revalidate = 300

const staticRoutes: MetadataRoute.Sitemap = [
  {
    url: absoluteUrl('/'),
    changeFrequency: 'weekly',
    priority: 1,
  },
  {
    url: absoluteUrl('/apps'),
    changeFrequency: 'weekly',
    priority: 0.9,
  },
  {
    url: absoluteUrl('/blog'),
    changeFrequency: 'weekly',
    priority: 0.7,
  },
  {
    url: absoluteUrl('/docs'),
    changeFrequency: 'weekly',
    priority: 0.7,
  },
  {
    url: absoluteUrl('/guides'),
    changeFrequency: 'weekly',
    priority: 0.7,
  },
]

function getDocs<T>(result: { docs: T[] } | null): T[] {
  return result?.docs ?? []
}

function lastModified(item: { publishedAt?: string | null; updatedAt?: string }) {
  return item.updatedAt ?? item.publishedAt ?? new Date().toISOString()
}

function getAppSlug(app: AppFeaturePage['app'], appSlugsById: Map<string, string>) {
  if (typeof app === 'object' && app !== null && 'slug' in app) {
    return app.slug
  }

  return appSlugsById.get(String(app))
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const sitemapFetchOptions = { fetchOptions: { next: { revalidate: 300, tags: cmsTags.all() } } }
  const [appsResult, postsResult, docsResult, guidesResult, pagesResult, featuresResult] =
    await Promise.all([
      cms.apps.find({ ...sitemapFetchOptions, limit: 100, sort: 'name' }).catch(() => null),
      cms.posts.find({ ...sitemapFetchOptions, limit: 100, sort: '-publishedAt' }).catch(() => null),
      cms.docs.find({ ...sitemapFetchOptions, limit: 100, sort: 'section,order,title' }).catch(() => null),
      cms.guides.find({ ...sitemapFetchOptions, limit: 100, sort: 'difficulty,title' }).catch(() => null),
      cms.pages.find({ ...sitemapFetchOptions, limit: 100, sort: 'title' }).catch(() => null),
      cms.appFeaturePages.find({ ...sitemapFetchOptions, depth: 1, limit: 100, sort: 'order,title' }).catch(() => null),
    ])

  const apps = getDocs<App>(appsResult)
  const appSlugsById = new Map(apps.map((app) => [String(app.id), app.slug]))
  const reservedPageSlugs = new Set(['apps', 'blog', 'docs', 'guides', 'home'])
  const featureEntries = getDocs<AppFeaturePage>(featuresResult).reduce<MetadataRoute.Sitemap>(
    (entries, feature) => {
      const appSlug = getAppSlug(feature.app, appSlugsById)

      if (!appSlug) {
        return entries
      }

      entries.push({
        url: absoluteUrl(`/apps/${appSlug}/features/${feature.slug}`),
        lastModified: lastModified(feature),
        changeFrequency: 'monthly',
        priority: 0.7,
      })

      return entries
    },
    [],
  )

  return [
    ...staticRoutes,
    ...apps.map((app) => ({
      url: absoluteUrl(`/apps/${app.slug}`),
      lastModified: lastModified(app),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...featureEntries,
    ...getDocs<Post>(postsResult).map((post) => ({
      url: absoluteUrl(`/blog/${post.slug}`),
      lastModified: lastModified(post),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
    ...getDocs<Doc>(docsResult).map((doc) => ({
      url: absoluteUrl(`/docs/${doc.slug}`),
      lastModified: lastModified(doc),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
    ...getDocs<Guide>(guidesResult).map((guide) => ({
      url: absoluteUrl(`/guides/${guide.slug}`),
      lastModified: lastModified(guide),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
    ...getDocs<Page>(pagesResult)
      .filter((page) => !reservedPageSlugs.has(page.slug))
      .map((page) => ({
        url: absoluteUrl(`/${page.slug}`),
        lastModified: lastModified(page),
        changeFrequency: 'monthly' as const,
        priority: 0.5,
      })),
  ]
}
