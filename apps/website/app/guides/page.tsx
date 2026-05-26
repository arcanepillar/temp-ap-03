import type { Metadata } from 'next'
import { Badge, CardLink } from '@arcane/ui'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

export const metadata: Metadata = {
  title: 'Guides',
  description: 'Step-by-step guides for getting the most out of Arcane & Pillar apps.',
}

export const revalidate = 300

type Props = {
  searchParams?: Promise<{ app?: string }>
}

const difficultyVariant = {
  advanced: 'destructive',
  beginner: 'secondary',
  intermediate: 'outline',
} as const

export default async function GuidesPage({ searchParams }: Props) {
  const { app } = (await searchParams) ?? {}
  const guides = await cms.guides
    .find({
      fetchOptions: { next: { revalidate: 300, tags: cmsTags.collection('guides') } },
      limit: 30,
      sort: 'difficulty,title',
      where: app ? { appSlug: { equals: app } } : undefined,
    })
    .catch(() => ({ docs: [] }))

  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="mb-10 text-3xl font-bold text-zinc-900">
        {app ? `${app} guides` : 'Guides'}
      </h1>
      {guides.docs.length === 0 ? (
        <p className="text-zinc-500">No guides yet.</p>
      ) : (
        <div className="space-y-4">
          {guides.docs.map((guide) => (
            <CardLink key={guide.id} href={`/guides/${guide.slug}`}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-semibold text-zinc-900 group-hover:text-zinc-700">
                    {guide.title}
                  </h2>
                  {guide.estimatedTime && (
                    <p className="mt-1 text-xs text-zinc-400">{guide.estimatedTime}</p>
                  )}
                </div>
                <Badge variant={difficultyVariant[guide.difficulty]}>{guide.difficulty}</Badge>
              </div>
            </CardLink>
          ))}
        </div>
      )}
    </div>
  )
}
