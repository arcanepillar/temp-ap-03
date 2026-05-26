import type { Metadata } from 'next'
import { CardLink } from '@arcane/ui'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

export const metadata: Metadata = {
  title: 'Apps',
  description: 'BigCommerce apps built by Arcane & Pillar.',
}

export const revalidate = 300

export default async function AppsPage() {
  const apps = await cms.apps
    .find({
      fetchOptions: { next: { revalidate: 300, tags: cmsTags.collection('apps') } },
      limit: 20,
      sort: 'name',
    })
    .catch(() => ({ docs: [] }))

  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="mb-4 text-3xl font-bold text-zinc-900">Apps</h1>
      <p className="mb-10 text-zinc-600">
        Focused tools for BigCommerce merchants. Install directly from the BigCommerce App
        Marketplace.
      </p>
      {apps.docs.length === 0 ? (
        <p className="text-zinc-500">No apps listed yet.</p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2">
          {apps.docs.map((app) => (
            <CardLink key={app.id} href={`/apps/${app.slug}`}>
              <h2 className="mb-2 text-lg font-semibold text-zinc-900 group-hover:text-zinc-700">
                {app.name}
              </h2>
              {app.summary && <p className="text-sm text-zinc-600">{app.summary}</p>}
            </CardLink>
          ))}
        </div>
      )}
    </div>
  )
}
