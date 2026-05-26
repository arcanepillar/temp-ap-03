import type { Metadata } from 'next'
import { CardLink } from '@arcane/ui'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

export const metadata: Metadata = {
  title: 'Blog',
  description: 'Updates, tips, and news from Arcane & Pillar.',
}

export const revalidate = 300

export default async function BlogPage() {
  const posts = await cms.posts
    .find({
      fetchOptions: { next: { revalidate: 300, tags: cmsTags.collection('posts') } },
      limit: 20,
      sort: '-publishedAt',
    })
    .catch(() => ({ docs: [] }))

  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="mb-10 text-3xl font-bold text-zinc-900">Blog</h1>
      {posts.docs.length === 0 ? (
        <p className="text-zinc-500">No posts yet.</p>
      ) : (
        <div className="space-y-4">
          {posts.docs.map((post) => (
            <CardLink key={post.id} href={`/blog/${post.slug}`}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-semibold text-zinc-900 group-hover:text-zinc-700">
                    {post.title}
                  </h2>
                  {post.excerpt && (
                    <p className="mt-1 text-sm text-zinc-600">{post.excerpt}</p>
                  )}
                </div>
                {post.publishedAt && (
                  <p className="flex-shrink-0 text-xs text-zinc-400">
                    {new Date(post.publishedAt).toLocaleDateString('en-US', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                )}
              </div>
            </CardLink>
          ))}
        </div>
      )}
    </div>
  )
}
