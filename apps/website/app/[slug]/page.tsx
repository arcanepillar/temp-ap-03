import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ContentRenderer } from '@/app/components/content-renderer'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

type Props = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const page = await cms.pages.findBySlug(slug, {
    fetchOptions: { next: { tags: cmsTags.doc('pages', slug) } },
  }).catch(() => null)

  if (!page) {
    return {}
  }

  return {
    title: page.seo?.title ?? page.title,
    description: page.seo?.description ?? undefined,
    robots: page.seo?.noIndex ? { index: false, follow: false } : undefined,
  }
}

export const revalidate = 300

export default async function CmsPage({ params }: Props) {
  const { slug } = await params
  const page = await cms.pages.findBySlug(slug, {
    fetchOptions: { next: { revalidate: 300, tags: cmsTags.doc('pages', slug) } },
  }).catch(() => null)

  if (!page) {
    notFound()
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <div className="mb-6">
        <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-700">
          Home
        </Link>
      </div>
      <h1 className="mb-8 text-3xl font-bold text-zinc-900">{page.title}</h1>
      <ContentRenderer blocks={page.content} />
    </div>
  )
}
