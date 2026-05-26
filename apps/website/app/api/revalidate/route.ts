import { revalidateTag } from 'next/cache'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

const MAX_TAGS = 20

// Accepted tag segments — must match the CMS collection tag map in the revalidation hook.
const VALID_SEGMENTS = new Set([
  'apps',
  'app-feature-pages',
  'pages',
  'posts',
  'docs',
  'guides',
  'categories',
  'tags',
  'announcements',
  'banners',
  'changelog',
  'faqs',
  'feature-flags',
  'onboarding-steps',
  'promotions',
  'support-links',
  'app-content',
])

function isValidTag(tag: string): boolean {
  if (tag === 'cms') return true

  const parts = tag.split(':')
  if (parts[0] !== 'cms' || parts.length < 2 || parts.length > 3) return false

  return VALID_SEGMENTS.has(parts[1])
}

export async function POST(request: NextRequest) {
  const secret = process.env.CMS_REVALIDATE_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'Revalidation not configured' }, { status: 503 })
  }

  const auth = request.headers.get('authorization')
  if (!auth || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    !Array.isArray((body as Record<string, unknown>).tags)
  ) {
    return NextResponse.json({ error: 'Body must include a tags array' }, { status: 400 })
  }

  const { tags } = body as { tags: unknown[] }

  if (tags.length === 0) {
    return NextResponse.json({ error: 'tags array must not be empty' }, { status: 400 })
  }

  if (tags.length > MAX_TAGS) {
    return NextResponse.json(
      { error: `Too many tags — maximum is ${MAX_TAGS}` },
      { status: 400 },
    )
  }

  const invalidTags = tags.filter((t) => typeof t !== 'string' || !isValidTag(t))
  if (invalidTags.length > 0) {
    return NextResponse.json(
      { error: 'Unknown or malformed tags', invalidTags },
      { status: 400 },
    )
  }

  const validTags = tags as string[]
  for (const tag of validTags) {
    revalidateTag(tag)
  }

  return NextResponse.json({ revalidated: true, tags: validTags })
}
