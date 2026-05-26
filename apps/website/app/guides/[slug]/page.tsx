import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Badge } from '@arcane/ui'
import { RichTextRenderer } from '@/app/components/content-renderer'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

type Props = {
  params: Promise<{ slug: string }>
}

const difficultyVariant = {
  advanced: 'destructive',
  beginner: 'secondary',
  intermediate: 'outline',
} as const

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const guide = await cms.guides.findBySlug(slug, {
    fetchOptions: { next: { tags: cmsTags.doc('guides', slug) } },
  }).catch(() => null)

  if (!guide) {
    return {}
  }

  return {
    title: guide.seo?.title ?? guide.title,
    description: guide.seo?.description ?? undefined,
    robots: guide.seo?.noIndex ? { index: false, follow: false } : undefined,
  }
}

export const revalidate = 300

export default async function GuidePage({ params }: Props) {
  const { slug } = await params
  const guide = await cms.guides
    .findBySlug(slug, {
      fetchOptions: { next: { revalidate: 300, tags: cmsTags.doc('guides', slug) } },
    })
    .catch(() => null)

  if (!guide) {
    notFound()
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <div className="mb-2">
        <Link href="/guides" className="text-sm text-zinc-500 hover:text-zinc-700">
          ← Guides
        </Link>
      </div>
      <div className="mb-4 flex items-center gap-3">
        <Badge variant={difficultyVariant[guide.difficulty]}>{guide.difficulty}</Badge>
        {guide.estimatedTime && (
          <span className="text-xs text-zinc-400">{guide.estimatedTime}</span>
        )}
      </div>
      <h1 className="mb-8 text-3xl font-bold text-zinc-900">{guide.title}</h1>
      <RichTextRenderer content={guide.content} />
    </div>
  )
}
