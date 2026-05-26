import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ContentRenderer } from '@/app/components/content-renderer'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

type Props = {
  params: Promise<{ featureSlug: string; slug: string }>
}

async function getFeaturePage(appSlug: string, featureSlug: string) {
  const app = await cms.apps.findBySlug(appSlug, {
    fetchOptions: { next: { revalidate: 300, tags: cmsTags.doc('apps', appSlug) } },
  }).catch(() => null)

  if (!app) {
    return { app: null, feature: null }
  }

  const feature = await cms.appFeaturePages
    .findBySlug(featureSlug, {
      depth: 1,
      fetchOptions: { next: { revalidate: 300, tags: cmsTags.doc('app-feature-pages', featureSlug) } },
      where: { app: { equals: app.id } },
    })
    .catch(() => null)

  return { app, feature }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { featureSlug, slug } = await params
  const { app, feature } = await getFeaturePage(slug, featureSlug)

  if (!app || !feature) {
    return {}
  }

  return {
    title: feature.seo?.title ?? `${feature.title} | ${app.name}`,
    description: feature.seo?.description ?? feature.summary ?? app.summary ?? undefined,
    robots: feature.seo?.noIndex ? { index: false, follow: false } : undefined,
  }
}

export const revalidate = 300

export default async function AppFeaturePage({ params }: Props) {
  const { featureSlug, slug } = await params
  const { app, feature } = await getFeaturePage(slug, featureSlug)

  if (!app || !feature) {
    notFound()
  }

  return (
    <div>
      <section className="border-b border-zinc-200 bg-white">
        <div className="mx-auto max-w-4xl px-6 py-16">
          <Link
            href={`/apps/${app.slug}`}
            className="mb-6 block text-sm text-zinc-500 hover:text-zinc-700"
          >
            {app.name}
          </Link>
          {feature.featureCategory && (
            <p className="mb-3 text-sm font-medium text-zinc-500">{feature.featureCategory}</p>
          )}
          <h1 className="text-4xl font-bold text-zinc-900">{feature.title}</h1>
          {feature.summary && (
            <p className="mt-5 max-w-2xl text-lg text-zinc-600">{feature.summary}</p>
          )}
        </div>
      </section>
      <main className="mx-auto max-w-3xl px-6 py-16">
        <ContentRenderer blocks={feature.content} />
      </main>
    </div>
  )
}
