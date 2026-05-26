import type { Metadata } from 'next'
import { CardLink } from '@arcane/ui'
import { cms } from '@/lib/cms'
import { cmsTags } from '@/lib/tags'

export const metadata: Metadata = {
  title: 'Documentation',
  description: 'Guides and references for Arcane & Pillar apps.',
}

export const revalidate = 300

export default async function DocsPage() {
  const docs = await cms.docs
    .find({
      fetchOptions: { next: { revalidate: 300, tags: cmsTags.collection('docs') } },
      limit: 50,
      sort: 'section,order,title',
    })
    .catch(() => ({ docs: [] }))

  const sections = docs.docs.reduce<Record<string, typeof docs.docs>>((acc, doc) => {
    const section = doc.section ?? 'General'
    acc[section] = [...(acc[section] ?? []), doc]
    return acc
  }, {})

  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="mb-10 text-3xl font-bold text-zinc-900">Documentation</h1>
      {Object.keys(sections).length === 0 ? (
        <p className="text-zinc-500">No documentation yet.</p>
      ) : (
        <div className="space-y-12">
          {Object.entries(sections).map(([section, sectionDocs]) => (
            <div key={section}>
              <h2 className="mb-4 text-lg font-semibold text-zinc-700">{section}</h2>
              <div className="space-y-3">
                {sectionDocs.map((doc) => (
                  <CardLink key={doc.id} href={`/docs/${doc.slug}`}>
                    <span className="font-medium text-zinc-900 group-hover:text-zinc-700">
                      {doc.title}
                    </span>
                  </CardLink>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
