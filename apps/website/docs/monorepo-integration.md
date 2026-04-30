# Website — Monorepo Integration Todos

Last updated: 2026-04-29

## Context

The `website` app is in the monorepo at `apps/website/`. It already uses workspace packages
(`@arcane/content-client`, `@arcane/ui`) via `workspace:*`. The content client now exposes the
CMS REST contract; the primary website gap is building pages against that client and fleshing out
`@arcane/ui`.

---

## Priority 1 — Implement `@arcane/content-client`

The website imports `@arcane/content-client`, which now exposes typed helpers for CMS collections
and `/app-content/[appSlug]`.

- [x] **Design and implement `createContentClient`**
  - Typed fetch wrapper over the CMS REST API (`/api/[collection]`)
  - Pagination support (`limit`, `page`, `where`)
  - `depth` param for populated relations
  - Edge-compatible (no Node.js-only APIs)
  - See `knowledge/packages/content-client.md` for the intended API shape.

- [x] **Generate or hand-write CMS type interfaces**
  - Option A: Run `pnpm generate:types` in `apps/cms/` and import the types from there.
  - Option B: Hand-write interfaces matching CMS collection shapes.
  - Current implementation uses hand-written public interfaces aligned to CMS generated types.

- [ ] **Create `apps/website/lib/cms.ts`**
  - Single instantiation of the content client with `NEXT_PUBLIC_CMS_URL`.

---

## Priority 2 — Build Out Core Pages

- [ ] **Home page** — marketing landing page with CMS-driven content
- [ ] **Blog** — list + detail pages from CMS `posts` collection
- [ ] **Docs** — documentation pages from CMS `docs` collection, linked to `content/docs/`
- [ ] **Guides** — guide pages from CMS `guides` collection, linked to `content/guides/`
- [ ] **App product pages** — per-app marketing pages (duplicator, widgets)
- [ ] **App feature pages** — feature/widget detail pages from CMS `appFeaturePages`

---

## Priority 3 — Build Out `@arcane/ui`

- [ ] **Audit needed components** — identify all design primitives needed by website pages
- [ ] **Build out component library** — typography, layout, nav, cards, buttons, forms
- [ ] **Set up Storybook or visual tests** (optional) for component development

---

## Priority 4 — Cloudflare Pages Config

- [ ] **Verify build output config** — Next.js output should be `standalone` or `export` per CF Pages requirements
- [ ] **Set environment variables** in Cloudflare Pages project settings (`NEXT_PUBLIC_CMS_URL`)
- [ ] **Configure custom domain** in Cloudflare Pages
- [ ] **Set up CI/CD** — connect GitHub to Cloudflare Pages for automatic deploys

---

## Priority 5 — SEO & Performance

- [ ] **Add sitemap.xml** generation
- [ ] **Add metadata** to all pages using Next.js Metadata API
- [ ] **Set up Cloudflare caching rules** for static and ISR content
  - See `knowledge/caching-strategy.md`

---

## Already Done

- [x] App scaffolded in `apps/website/`
- [x] `@arcane/content-client` and `@arcane/ui` wired as workspace dependencies
- [x] `CLAUDE.md` and `AGENTS.md` written with correct monorepo paths
- [x] Knowledge files updated with app summary at `knowledge/apps/website.md`
