# Duplicator — Monorepo Integration Todos

Last updated: 2026-04-29

## Context

The `duplicator` app (formerly `page-duplicator`) was moved from a standalone sibling directory
into `apps/duplicator/` in the pnpm monorepo (ADR 0003). The app code is intact but several
integration steps are needed to work cleanly in the monorepo.

---

## Priority 0 — Migrate Product Docs from `knowledge/apps/` (URGENT)

The detailed product docs for this app were copied into `knowledge/apps/page-duplicator/` from
the old structure. They must move to `apps/duplicator/docs/` — product docs belong in the app,
not in the shared knowledge layer.

Files to migrate (use `git mv` to preserve history):

```
knowledge/apps/page-duplicator/overview.md       → apps/duplicator/docs/overview.md
knowledge/apps/page-duplicator/features.md       → apps/duplicator/docs/features.md
knowledge/apps/page-duplicator/workflows.md      → apps/duplicator/docs/workflows.md
knowledge/apps/page-duplicator/data-model.md     → apps/duplicator/docs/data-model.md
knowledge/apps/page-duplicator/api-surface.md    → apps/duplicator/docs/api-surface.md
knowledge/apps/page-duplicator/security.md       → apps/duplicator/docs/security.md
knowledge/apps/page-duplicator/backlog.md        → apps/duplicator/docs/backlog.md
knowledge/apps/page-duplicator/known-gaps.md     → apps/duplicator/docs/known-gaps.md
knowledge/apps/page-duplicator/live-billing-sandbox-checklist.md → apps/duplicator/docs/live-billing-sandbox-checklist.md
knowledge/apps/page-duplicator/index.md          → apps/duplicator/docs/index.md
knowledge/apps/page-duplicator/progress/         → apps/duplicator/docs/progress/
knowledge/apps/page-duplicator/deep-dive/        → apps/duplicator/docs/deep-dive/
```

After migration: delete `knowledge/apps/page-duplicator/` directory.

- [ ] **Run git mv for all files above** (preserves git history)
- [ ] **Update any cross-links** in the migrated files that reference `../apps/page-duplicator/` → `./`
- [ ] **Update `apps/duplicator/CLAUDE.md` and `AGENTS.md`** doc paths (already set to `docs/` — verify match)

---

## Priority 1 — Fix Broken Paths & npm → pnpm

- [ ] **Switch package manager to pnpm**
  - App currently has `package-lock.json` (npm). Add `pnpm` to `package.json` engines.
  - Delete `package-lock.json`, run `pnpm install` to generate `pnpm-lock.yaml`.
  - Update `npm run *` commands in docs and this file to `pnpm run *`.

- [ ] **Add to root workspace `package.json` scripts**
  - Add `"dev:duplicator": "pnpm --filter duplicator dev"` to root `package.json`.

- [ ] **Verify `tsconfig.json` paths are monorepo-safe**
  - Check that no absolute paths point to old sibling directory locations.

---

## Priority 2 — Adopt Shared Packages (when ready)

- [ ] **Extract `lib/auth.ts` pattern → `@arcane/bigcommerce-auth`**
  - `widgets` has the same auth code. Once `@arcane/bigcommerce-auth` is published in the
    monorepo, replace `lib/auth.ts` with the package import.
  - Do not extract prematurely — wait for the package to be created.

- [ ] **Extract `proxy.ts` → `@arcane/embed` (or part of `@arcane/bigcommerce-auth`)**
  - Same pattern as `widgets/proxy.ts`. Extract when ready.

- [ ] **Use `@arcane/ui` for any shared design components**
  - Currently has its own component patterns. Audit overlap with website UI needs.

---

## Priority 3 — Platform API Integration

These items are future work per `knowledge/architecture.md`.

- [ ] **Register installs in shared platform DB**
  - When the platform DB is created, write install records there in addition to the app DB.
  - Read `knowledge/architecture.md` section on the shared Platform DB.

- [ ] **Query Platform API for cross-app store context**
  - When Platform API is live, replace any cross-app data lookups with Platform API calls.

---

## Priority 4 — Content / Docs Integration

- [ ] **Move any user-facing docs to `content/docs/duplicator/`**
  - App-facing user documentation (not AI memory) belongs in `content/docs/`.
  - Internal AI memory stays in `docs/`.

- [ ] **Add changelogs to `content/changelog/duplicator/`**
  - Start versioned changelog entries when shipping significant features.

---

## Already Done

- [x] App moved to `apps/duplicator/`
- [x] `CLAUDE.md` and `AGENTS.md` updated with correct monorepo paths (`../../../knowledge/`)
- [x] Knowledge files updated with app summary at `knowledge/apps/duplicator.md`
