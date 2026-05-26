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
  const post = await cms.posts.findBySlug(slug, {
    fetchOptions: { next: { tags: cmsTags.doc('posts', slug) } },
  }).catch(() => null)

  if (!post) {
    return {}
  }

  return {
    title: post.seo?.title ?? post.title,
    description: post.seo?.description ?? post.excerpt ?? undefined,
    robots: post.seo?.noIndex ? { index: false, follow: false } : undefined,
  }
}

export const revalidate = 300

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params
  const post = await cms.posts
    .findBySlug(slug, {
      depth: 1,
      fetchOptions: { next: { revalidate: 300, tags: cmsTags.doc('posts', slug) } },
    })
    .catch(() => null)

  if (!post) {
    notFound()
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <div className="mb-2">
        <Link href="/blog" className="text-sm text-zinc-500 hover:text-zinc-700">
          ← Blog
        </Link>
      </div>
      {post.publishedAt && (
        <p className="mb-4 text-sm text-zinc-400">
          {new Date(post.publishedAt).toLocaleDateString('en-US', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </p>
      )}
      <h1 className="mb-6 text-3xl font-bold text-zinc-900">{post.title}</h1>
      {post.excerpt && <p className="mb-8 text-lg text-zinc-600">{post.excerpt}</p>}
      <RichTextRenderer content={post.content} />
    </div>
  )
}
