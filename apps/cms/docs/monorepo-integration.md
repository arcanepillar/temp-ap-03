# CMS — Monorepo Integration Todos

Last updated: 2026-04-29

## Context

The `cms` app (Payload 3.x) is in the monorepo at `apps/cms/`. R2 storage is enabled. The
primary gaps are: collections need to be defined for the website, and `@arcane/content-client`
needs to match the actual API shapes the CMS exposes.

---

## Priority 1 — Define Core Collections

- [x] **Posts** — blog posts (title, slug, content, author, publishedAt, category, tags, coverImage)
- [x] **Pages** — marketing pages (title, slug, content blocks, SEO metadata)
- [x] **Docs** — documentation articles (title, slug, content, section, order, app)
- [x] **Guides** — how-to guides (title, slug, content, app, difficulty, estimatedTime)
- [x] **Apps** — app landing/dashboard metadata (name, slug, docs/support URLs, summary, SEO)
- [x] **App Feature Pages** — per-app feature/widget pages (title, slug, app, summary, cover image, content blocks)
- [x] **Media** — file uploads via R2
- [x] **Categories / Tags** — taxonomy collections referenced by Posts

Note: Collection fields define the REST API shape that `@arcane/content-client` must match.
Define collections before implementing the client SDK.

---

## Priority 2 — Access Control

- [x] **Public read for published content** — posts, pages, docs, guides should be readable
  without authentication for published items
- [x] **Draft mode** — unpublished content requires authentication
- [x] **Admin-only write** — all create/update/delete operations require admin session

## Priority 3 — App Dashboard Content API

- [x] **App content collections** — banners, announcements, FAQs, promotions, support links,
  onboarding steps, feature flags, and changelog entries
- [x] **Campaign targeting metadata** — banners and promotions can set optional `campaignKey`
  values such as `cross_sell:widgets`; embedded app backends filter those entries with Platform API
  eligibility before rendering.
- [x] **Public aggregate endpoint** — `GET /app-content/[appSlug]`
- [x] **Cache headers** — `Cache-Control: public, s-maxage=300, stale-while-revalidate=3600`
- [x] **Safe response shape** — strips draft/status/system fields from app-content entries

---

## Priority 4 — Verify REST API for Content Client

- [x] **Test collection endpoints** — public reads and access control covered by integration tests
- [x] **Document query params** — `@arcane/content-client` supports `limit`, `page`, `where`, `depth`, and `sort`
- [x] **Collection type interfaces** for use in `@arcane/content-client`
  - Run `pnpm generate:types`; the client keeps hand-written public interfaces aligned to the generated shapes.

---

## Priority 5 — Content / `content/` Folder Alignment

The `content/` folder at the repo root is for source content files (markdown, MDX) that get
imported or pushed into the CMS. This is optional — some teams manage all content in the CMS
admin UI. Decide the editorial workflow:

- [x] **Option A: CMS-first** — all content created/edited in Payload admin UI; `content/` not used. **Chosen approach.**
- [x] **Option B: File-first** — deferred/not chosen. Option A is the editorial workflow. Revisit only if bulk-import from markdown becomes a requirement.

---

## Priority 6 — Railway Deploy

- [x] **Verify Dockerfile** is in `apps/cms/` and correct for Railway
- [x] **Set all required environment variables** in Railway service:
  `DATABASE_URL`, `PAYLOAD_SECRET`, `NEXT_PUBLIC_SERVER_URL`, and R2 vars
- [ ] **Confirm R2 bucket** is created and CORS configured for uploads
- [ ] **Test media upload** end-to-end in staging

---

## Already Done

- [x] App scaffolded in `apps/cms/` with Payload 3.x
- [x] R2 storage enabled via `@payloadcms/storage-s3`
- [x] Dockerfile and docker-compose present
- [x] `CLAUDE.md` and `AGENTS.md` written with correct monorepo paths
- [x] Knowledge files updated with app summary at `knowledge/apps/cms.md`
