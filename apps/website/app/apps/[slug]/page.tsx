import type { AppFeaturePage, Guide } from '@arcane/content-client'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CardLink } from '@arcane/ui'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

type Props = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const app = await cms.apps.findBySlug(slug, {
    fetchOptions: { next: { tags: cmsTags.doc('apps', slug) } },
  }).catch(() => null)

  if (!app) {
    return {}
  }

  return {
    title: app.seo?.title ?? app.name,
    description: app.seo?.description ?? app.summary ?? undefined,
    robots: app.seo?.noIndex ? { index: false, follow: false } : undefined,
  }
}

export const revalidate = 300

function getDocs<T>(result: { docs: T[] } | null): T[] {
  return result?.docs ?? []
}

export default async function AppPage({ params }: Props) {
  const { slug } = await params
  const app = await cms.apps.findBySlug(slug, {
    fetchOptions: { next: { revalidate: 300, tags: cmsTags.doc('apps', slug) } },
  }).catch(() => null)

  if (!app) {
    notFound()
  }

  const [featurePagesResult, guidesResult] = await Promise.all([
    cms.appFeaturePages
      .find({
        fetchOptions: { next: { revalidate: 300, tags: cmsTags.collection('app-feature-pages') } },
        limit: 20,
        sort: 'order,title',
        where: { app: { equals: app.id } },
      })
      .catch(() => null),
    cms.guides
      .find({
        fetchOptions: { next: { revalidate: 300, tags: cmsTags.collection('guides') } },
        limit: 6,
        sort: 'difficulty,title',
        where: { appSlug: { equals: slug } },
      })
      .catch(() => null),
  ])

  const featurePages = getDocs<AppFeaturePage>(featurePagesResult)
  const guides = getDocs<Guide>(guidesResult)

  return (
    <div>
      <section className="border-b border-zinc-200 bg-white">
        <div className="mx-auto max-w-4xl px-6 py-20">
          <Link href="/apps" className="mb-6 block text-sm text-zinc-500 hover:text-zinc-700">
            All apps
          </Link>
          <h1 className="mb-4 text-4xl font-bold text-zinc-900">{app.name}</h1>
          {app.summary && <p className="mb-8 max-w-2xl text-lg text-zinc-600">{app.summary}</p>}
          <div className="flex flex-wrap gap-3">
            {app.docsUrl && (
              <a
                className="border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
                href={app.docsUrl}
                rel="noopener noreferrer"
                target="_blank"
              >
                Documentation
              </a>
            )}
            {app.supportUrl && (
              <a
                className="border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
                href={app.supportUrl}
                rel="noopener noreferrer"
                target="_blank"
              >
                Support
              </a>
            )}
          </div>
        </div>
      </section>

      {featurePages.length > 0 && (
        <section className="mx-auto max-w-4xl px-6 py-16">
          <h2 className="mb-8 text-2xl font-semibold text-zinc-900">Features</h2>
          <div className="grid gap-6 sm:grid-cols-2">
            {featurePages.map((feature) => (
              <CardLink key={feature.id} href={`/apps/${slug}/features/${feature.slug}`}>
                <h3 className="mb-2 font-semibold text-zinc-900 group-hover:text-zinc-700">
                  {feature.title}
                </h3>
                {feature.summary && <p className="text-sm text-zinc-600">{feature.summary}</p>}
              </CardLink>
            ))}
          </div>
        </section>
      )}

      {guides.length > 0 && (
        <section className="border-t border-zinc-200 bg-white">
          <div className="mx-auto max-w-4xl px-6 py-16">
            <div className="mb-8 flex items-center justify-between gap-4">
              <h2 className="text-2xl font-semibold text-zinc-900">Guides</h2>
              <Link
                href={`/guides?app=${slug}`}
                className="text-sm font-medium text-zinc-600 hover:text-zinc-900"
              >
                All guides
              </Link>
            </div>
            <div className="space-y-3">
              {guides.map((guide) => (
                <CardLink key={guide.id} href={`/guides/${guide.slug}`}>
                  <span className="font-medium text-zinc-900 group-hover:text-zinc-700">
                    {guide.title}
                  </span>
                </CardLink>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
