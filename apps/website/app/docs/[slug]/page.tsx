import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { RichTextRenderer } from '@/app/components/content-renderer'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

type Props = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const doc = await cms.docs.findBySlug(slug, {
    fetchOptions: { next: { tags: cmsTags.doc('docs', slug) } },
  }).catch(() => null)

  if (!doc) {
    return {}
  }

  return {
    title: doc.seo?.title ?? doc.title,
    description: doc.seo?.description ?? undefined,
    robots: doc.seo?.noIndex ? { index: false, follow: false } : undefined,
  }
}

export const revalidate = 300

export default async function DocPage({ params }: Props) {
  const { slug } = await params
  const doc = await cms.docs
    .findBySlug(slug, {
      fetchOptions: { next: { revalidate: 300, tags: cmsTags.doc('docs', slug) } },
    })
    .catch(() => null)

  if (!doc) {
    notFound()
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <div className="mb-2">
        <Link href="/docs" className="text-sm text-zinc-500 hover:text-zinc-700">
          ← Docs
        </Link>
      </div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
        {doc.section}
      </p>
      <h1 className="mb-8 text-3xl font-bold text-zinc-900">{doc.title}</h1>
      <RichTextRenderer content={doc.content} />
    </div>
  )
}
