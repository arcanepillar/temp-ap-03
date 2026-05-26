import type { App, Guide, Page, Post } from '@arcane/content-client'
import type { Metadata } from 'next'
import Link from 'next/link'
import { CardLink } from '@arcane/ui'
import { ContentRenderer } from '@/app/components/content-renderer'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

export const metadata: Metadata = {
  title: 'BigCommerce Apps for Merchants',
  description:
    'Arcane & Pillar builds focused tools for BigCommerce merchants. Duplicate pages, manage widgets, and ship store improvements faster.',
}

export const revalidate = 300

const fallbackApps: Array<Pick<App, 'id' | 'name' | 'slug' | 'summary'>> = [
  {
    id: 'duplicator-fallback',
    name: 'Duplicator',
    slug: 'duplicator',
    summary: 'Duplicate BigCommerce pages and store content with less manual work.',
  },
  {
    id: 'widgets-fallback',
    name: 'Widgets',
    slug: 'widgets',
    summary: 'Manage reusable BigCommerce widget templates from one place.',
  },
]

function getDocs<T>(result: { docs: T[] } | null): T[] {
  return result?.docs ?? []
}

async function getHomePageContent() {
  const byType = await cms.pages
    .find({
      fetchOptions: { next: { revalidate: 300, tags: cmsTags.collection('pages') } },
      limit: 1,
      where: { pageType: { equals: 'home' } },
    })
    .catch(() => null)

  const homePage = getDocs<Page>(byType)[0]

  if (homePage) {
    return homePage
  }

  return cms.pages.findBySlug('home', {
    fetchOptions: { next: { revalidate: 300, tags: cmsTags.doc('pages', 'home') } },
  }).catch(() => null)
}

export default async function HomePage() {
  const [homePage, appsResult, postsResult, guidesResult] = await Promise.all([
    getHomePageContent(),
    cms.apps.find({ fetchOptions: { next: { revalidate: 300, tags: cmsTags.collection('apps') } }, limit: 20, sort: 'name' }).catch(() => null),
    cms.posts.find({ fetchOptions: { next: { revalidate: 300, tags: cmsTags.collection('posts') } }, limit: 3, sort: '-publishedAt' }).catch(() => null),
    cms.guides.find({ fetchOptions: { next: { revalidate: 300, tags: cmsTags.collection('guides') } }, limit: 3, sort: '-publishedAt' }).catch(() => null),
  ])

  const apps = getDocs<App>(appsResult)
  const posts = getDocs<Post>(postsResult)
  const guides = getDocs<Guide>(guidesResult)
  const appCards = apps.length > 0 ? apps : fallbackApps

  return (
    <div>
      <section className="border-b border-zinc-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <div className="max-w-3xl">
            <h1 className="text-4xl font-bold text-zinc-900 sm:text-5xl">
              {homePage?.title ?? 'BigCommerce tools that just work'}
            </h1>
            {homePage ? (
              <ContentRenderer blocks={homePage.content} className="mt-8" />
            ) : (
              <p className="mt-6 max-w-2xl text-lg text-zinc-600">
                Arcane & Pillar builds focused apps for BigCommerce merchants, from page
                duplication to widget template libraries.
              </p>
            )}
            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link
                className="inline-flex items-center justify-center bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
                href="/apps"
              >
                Explore apps
              </Link>
              <Link href="/docs" className="text-sm font-medium text-zinc-600 hover:text-zinc-900">
                Read the docs
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="mb-8 text-2xl font-semibold text-zinc-900">Apps</h2>
        <div className="grid gap-6 sm:grid-cols-2">
          {appCards.map((app) => (
            <CardLink key={app.id} href={`/apps/${app.slug}`}>
              <h3 className="mb-2 text-lg font-semibold text-zinc-900 group-hover:text-zinc-700">
                {app.name}
              </h3>
              {app.summary && <p className="text-sm text-zinc-600">{app.summary}</p>}
            </CardLink>
          ))}
        </div>
      </section>

      {posts.length > 0 && (
        <section className="border-t border-zinc-200 bg-white">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <div className="mb-8 flex items-center justify-between gap-4">
              <h2 className="text-2xl font-semibold text-zinc-900">From the blog</h2>
              <Link href="/blog" className="text-sm font-medium text-zinc-600 hover:text-zinc-900">
                All posts
              </Link>
            </div>
            <div className="grid gap-6 sm:grid-cols-3">
              {posts.map((post) => (
                <CardLink key={post.id} href={`/blog/${post.slug}`}>
                  {post.publishedAt && (
                    <p className="mb-1 text-xs text-zinc-400">
                      {new Date(post.publishedAt).toLocaleDateString('en-US', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                  )}
                  <h3 className="font-semibold text-zinc-900 group-hover:text-zinc-700">
                    {post.title}
                  </h3>
                  {post.excerpt && (
                    <p className="mt-2 line-clamp-2 text-sm text-zinc-600">{post.excerpt}</p>
                  )}
                </CardLink>
              ))}
            </div>
          </div>
        </section>
      )}

      {guides.length > 0 && (
        <section className="mx-auto max-w-6xl px-6 py-20">
          <div className="mb-8 flex items-center justify-between gap-4">
            <h2 className="text-2xl font-semibold text-zinc-900">Guides</h2>
            <Link href="/guides" className="text-sm font-medium text-zinc-600 hover:text-zinc-900">
              All guides
            </Link>
          </div>
          <div className="grid gap-6 sm:grid-cols-3">
            {guides.map((guide) => (
              <CardLink key={guide.id} href={`/guides/${guide.slug}`}>
                <h3 className="font-semibold text-zinc-900 group-hover:text-zinc-700">
                  {guide.title}
                </h3>
                {guide.estimatedTime && (
                  <p className="mt-1 text-xs text-zinc-400">{guide.estimatedTime}</p>
                )}
              </CardLink>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
