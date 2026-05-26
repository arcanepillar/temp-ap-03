/**
 * @module hooks/revalidate-website
 *
 * Payload collection hooks that trigger Next.js on-demand cache revalidation
 * on the website whenever CMS content changes.
 *
 * Architecture:
 * 1. The CMS calls the website's `POST /api/revalidate` endpoint with an array
 *    of cache tags immediately after a document is saved or deleted.
 * 2. The website endpoint calls `revalidateTag()` for each tag, invalidating
 *    only the pages that depend on the changed content.
 *
 * Tag naming convention (must stay in sync with `lib/tags.ts` on the website):
 * - `cms:<segment>` — invalidates all pages using any document from the collection.
 * - `cms:<segment>:<slug>` — invalidates only the page for that specific document.
 *
 * Revalidation is intentionally fire-and-forget with a 5-second timeout. If the
 * website is unreachable (e.g. during a deploy) the CMS operation still succeeds —
 * the website will serve stale content until the next 300-second `revalidate` window
 * or until the next successful revalidation webhook.
 *
 * Both `WEBSITE_REVALIDATE_URL` and `CMS_REVALIDATE_SECRET` must be set in the CMS
 * environment for revalidation to fire. Missing env vars silently skip the webhook
 * so local development works without configuring the website URL.
 */
import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'

/**
 * Maps Payload collection slugs to the URL segment used in cache tag names.
 *
 * Payload slugs use camelCase (e.g. `appFeaturePages`) while cache tags use
 * kebab-case (e.g. `app-feature-pages`) to match the website's URL convention.
 * This map is the single source of truth for that mapping.
 */
const COLLECTION_SEGMENTS: Record<string, string> = {
  apps: 'apps',
  appFeaturePages: 'app-feature-pages',
  pages: 'pages',
  posts: 'posts',
  docs: 'docs',
  guides: 'guides',
  categories: 'categories',
  tags: 'tags',
  announcements: 'announcements',
  banners: 'banners',
  changelog: 'changelog',
  faqs: 'faqs',
  featureFlags: 'feature-flags',
  onboardingSteps: 'onboarding-steps',
  promotions: 'promotions',
  supportLinks: 'support-links',
}

/**
 * Builds the cache tag array for a changed or deleted document.
 *
 * Always emits the collection-level tag (`cms:<segment>`). If the document has
 * a slug, also emits the document-level tag (`cms:<segment>:<slug>`) so only the
 * specific page is invalidated when an individual document changes.
 *
 * Returns an empty array for collections not registered in `COLLECTION_SEGMENTS`,
 * which silently skips revalidation for untracked collections (e.g. `users`).
 */
function buildTags(collectionSlug: string, doc: Record<string, unknown>): string[] {
  const segment = COLLECTION_SEGMENTS[collectionSlug]
  if (!segment) return []

  const tags = [`cms:${segment}`]
  const slug = typeof doc.slug === 'string' ? doc.slug : null
  if (slug) tags.push(`cms:${segment}:${slug}`)

  return tags
}

/**
 * POSTs an array of cache tags to the website's revalidation endpoint.
 *
 * Fails silently on network errors, non-2xx responses, or missing env vars so that
 * CMS saves are never blocked by a temporarily unreachable website.
 *
 * The 5-second `AbortSignal.timeout` prevents the Railway container from holding
 * open a connection indefinitely if the website is slow to respond.
 */
async function sendRevalidateWebhook(tags: string[]): Promise<void> {
  const url = process.env.WEBSITE_REVALIDATE_URL
  const secret = process.env.CMS_REVALIDATE_SECRET

  if (!url || !secret || tags.length === 0) return

  try {
    await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(5000),
    })
  } catch {
    // Revalidation is best-effort — never block the CMS operation
  }
}

/**
 * Creates a Payload `afterChange` hook that triggers website cache revalidation
 * when a document is saved or published.
 *
 * @param collectionSlug - The Payload collection slug (e.g. `'posts'`).
 */
export function makeRevalidateAfterChange(collectionSlug: string): CollectionAfterChangeHook {
  return async ({ doc }) => {
    await sendRevalidateWebhook(buildTags(collectionSlug, doc as Record<string, unknown>))
    return doc
  }
}

/**
 * Creates a Payload `afterDelete` hook that triggers website cache revalidation
 * when a document is deleted.
 *
 * @param collectionSlug - The Payload collection slug (e.g. `'posts'`).
 */
export function makeRevalidateAfterDelete(collectionSlug: string): CollectionAfterDeleteHook {
  return async ({ doc }) => {
    await sendRevalidateWebhook(buildTags(collectionSlug, doc as Record<string, unknown>))
  }
}
