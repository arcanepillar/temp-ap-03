import { createContentClient } from '@arcane/content-client'

export const CMS_REVALIDATE_SECONDS = 300

if (!process.env.NEXT_PUBLIC_CMS_URL) {
  throw new Error('NEXT_PUBLIC_CMS_URL is not set')
}

export const cms = createContentClient({
  baseUrl: process.env.NEXT_PUBLIC_CMS_URL,
  fetchOptions: { next: { revalidate: CMS_REVALIDATE_SECONDS } },
})
