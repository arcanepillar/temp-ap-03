# Roadmap

Master checklist for outstanding monorepo work. Each item links to the file where detail and
sub-tasks live. Update this file as tasks are completed.

Last reviewed: 2026-04-30

---

## Tier 1 — Blocking or High-Risk

- [x] **T1-1** Design Platform DB schema → [`packages/platform-db/prisma/schema.prisma`](packages/platform-db/prisma/schema.prisma) ✓
- [x] **T1-2** Scaffold Platform API service (`apps/platform-api/`) ✓
- [x] **T1-3** Create `@arcane/platform-db` package ✓
- [ ] **T1-4** Set up CI/CD pipeline → [`knowledge/infra/ci.md`](knowledge/infra/ci.md)
- [ ] **T1-5** Deploy website to Cloudflare Workers (first production deploy) → [`apps/website/docs/monorepo-integration.md`](apps/website/docs/monorepo-integration.md)
- [x] **T1-6** Verify / implement `@arcane/content-client` ✓

## Tier 2 — Quality / Stability

- [x] **T2-1** Add `dist/` compiled output to all packages ✓
- [x] **T2-2** Add root `tsconfig.base.json` ✓
- [x] **T2-3** Add shared ESLint config package (`packages/eslint-config/`) ✓
- [x] **T2-4** Add tests to `@arcane/app-shell` ✓
- [x] **T2-5** Bring `apps/widgets/docs/` to parity with duplicator ✓

## Tier 3 — Developer Experience

- [x] **T3-2** Add `"test": "pnpm -r test"` to root `package.json` ✓
- [ ] **T3-1** Design CMS on-demand revalidation → [`knowledge/decisions/0005-cms-revalidation.md`](knowledge/decisions/0005-cms-revalidation.md)
  - Drafted; waiting for design approval before implementation
- [x] **T3-3** Write local full-stack dev setup guide → [`knowledge/local-dev-setup.md`](knowledge/local-dev-setup.md) ✓
- [x] **T3-4** Approve Platform API decision record (ADR 0004) → [`knowledge/decisions/0004-platform-api.md`](knowledge/decisions/0004-platform-api.md) ✓
- [ ] **T3-5** Plan `@arcane/admin-auth` extraction (when second app needs admin panel) → [`knowledge/packages/planned.md`](knowledge/packages/planned.md)

---

## Future App Checklist

When a third BigCommerce app is added, verify all of the following before writing code:

- [ ] `knowledge/bootstrap/new-bigcommerce-app.md` includes Platform API registration step (requires T1-3)
- [ ] New app's `package.json` pre-wires `@arcane/bigcommerce-auth`, `@arcane/embed`, `@arcane/app-shell`, `@arcane/bigcommerce-billing`, and `@arcane/ui` from day one
- [ ] Root `package.json` has `dev:appname` and `build:appname` scripts
- [ ] `knowledge/apps/appname.md` and `apps/appname/CLAUDE.md` exist before any code is written
- [ ] New app writes installs to Platform DB on install (requires T1-3 to be complete)
