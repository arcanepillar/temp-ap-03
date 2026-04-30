# CMS — Monorepo Integration Todos

Last updated: 2026-04-29

## Context

The `cms` app (Payload 3.x) is in the monorepo at `apps/cms/`. R2 storage is enabled. The
primary gaps are: collections need to be defined for the website, and `@arcane/content-client`
needs to match the actual API shapes the CMS exposes.

---

## Priority 1 — Define Core Collections

- [ ] **Posts** — blog posts (title, slug, content, author, publishedAt, category, tags, coverImage)
- [ ] **Pages** — marketing pages (title, slug, content blocks, SEO metadata)
- [ ] **Docs** — documentation articles (title, slug, content, section, order, app)
- [ ] **Guides** — how-to guides (title, slug, content, app, difficulty, estimatedTime)
- [ ] **Media** — file uploads via R2 (already configured, just needs collection defined)
- [ ] **Categories / Tags** — taxonomy collections referenced by Posts

Note: Collection fields define the REST API shape that `@arcane/content-client` must match.
Define collections before implementing the client SDK.

---

## Priority 2 — Access Control

- [ ] **Public read for published content** — posts, pages, docs, guides should be readable
  without authentication for published items
- [ ] **Draft mode** — unpublished content should require authentication
- [ ] **Admin-only write** — all create/update/delete operations require admin session

---

## Priority 3 — Verify REST API for Content Client

- [ ] **Test collection endpoints** — `GET /api/posts`, `GET /api/posts/[slug]`, etc.
- [ ] **Document query params** — confirm `limit`, `page`, `where`, `depth` behavior
- [ ] **Export collection type interfaces** for use in `@arcane/content-client`
  - Run `pnpm generate:types` and export types from `src/payload-types.ts`

---

## Priority 4 — Content / `content/` Folder Alignment

The `content/` folder at the repo root is for source content files (markdown, MDX) that get
imported or pushed into the CMS. This is optional — some teams manage all content in the CMS
admin UI. Decide the editorial workflow:

- [ ] **Option A: CMS-first** — all content created/edited in Payload admin UI; `content/` not used
- [ ] **Option B: File-first** — markdown files in `content/` as source, imported into CMS on deploy
- Recommendation: start with CMS-first (Option A) for simplicity

---

## Priority 5 — Railway Deploy

- [ ] **Verify Dockerfile** is in `apps/cms/` and correct for Railway
- [ ] **Set all required environment variables** in Railway service:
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
