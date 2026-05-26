export const cmsTags = {
  all: () => ['cms'],
  collection: (segment: string) => ['cms', `cms:${segment}`],
  doc: (segment: string, slug: string) => ['cms', `cms:${segment}`, `cms:${segment}:${slug}`],
  appContent: (appSlug?: string) =>
    appSlug ? ['cms', 'cms:app-content', `cms:app-content:${appSlug}`] : ['cms', 'cms:app-content'],
} as const
