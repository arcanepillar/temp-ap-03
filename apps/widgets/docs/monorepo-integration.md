# Widgets — Monorepo Integration Todos

Last updated: 2026-04-29

## Context

The `widgets` app was moved from a standalone sibling directory into `apps/widgets/` in the
pnpm monorepo (ADR 0003). The app code is intact but several integration steps are needed.

---

## Priority 0 — Migrate Product Docs from `knowledge/apps/` (URGENT)

The detailed product docs for this app were copied into `knowledge/apps/widgets/` from the old
structure. They must move to `apps/widgets/docs/` — product docs belong in the app, not in
the shared knowledge layer.

Files to migrate (use `git mv` to preserve history):

```
knowledge/apps/widgets/overview.md      → apps/widgets/docs/overview.md
knowledge/apps/widgets/domain-rules.md  → apps/widgets/docs/domain-rules.md
knowledge/apps/widgets/api-surface.md   → apps/widgets/docs/api-surface.md
knowledge/apps/widgets/index.md         → apps/widgets/docs/index.md
knowledge/apps/widgets/progress/        → apps/widgets/docs/progress/
```

After migration: delete `knowledge/apps/widgets/` directory.

- [ ] **Run git mv for all files above** (preserves git history)
- [ ] **Update any cross-links** in migrated files
- [ ] **Verify `apps/widgets/CLAUDE.md` and `AGENTS.md`** doc paths match (already set to `docs/`)

---

## Priority 1 — Fix Broken Paths & npm → pnpm

- [ ] **Switch package manager to pnpm**
  - App currently has `package-lock.json` (npm). Add `pnpm` to `package.json` engines.
  - Delete `package-lock.json`, run `pnpm install` to generate `pnpm-lock.yaml`.
  - Update `npm run *` commands in docs to `pnpm run *`.

- [ ] **Add to root workspace `package.json` scripts**
  - Add `"dev:widgets": "pnpm --filter widgets dev"` to root `package.json`.

- [ ] **Verify `tsconfig.json` paths are monorepo-safe**
  - Check that no absolute paths point to old sibling directory locations.

- [ ] **Remove stale `docs/reusable/**` references**
  - The `widgets` app migrated its reusable docs to `knowledge/` on 2026-04-23.
  - Verify no stale cross-links remain in `docs/`.

---

## Priority 2 — Adopt Shared Packages (when ready)

- [ ] **Extract `lib/auth.ts` pattern → `@arcane/bigcommerce-auth`**
  - `duplicator` has the same auth code. Once the package is ready, replace `lib/auth.ts`.
  - See `knowledge/packages/planned.md` for extraction criteria.

- [ ] **Extract `proxy.ts` → `@arcane/embed`**
  - Same `proxy.ts` pattern as `duplicator`. Extract when both apps are stable.

- [ ] **Use `@arcane/ui` for any shared design components**
  - Audit component overlap with website and other apps.

---

## Priority 3 — Platform API Integration

- [ ] **Register installs in shared platform DB**
  - When the platform DB is created, write install records there in addition to the app DB.
  - Read `knowledge/architecture.md` section on the shared Platform DB.

- [ ] **Query Platform API for cross-app store context**
  - When Platform API is live, replace any cross-app data lookups with Platform API calls.

---

## Priority 4 — Content / Docs Integration

- [ ] **Move user-facing docs to `content/docs/widgets/`**
  - User documentation belongs in `content/docs/`. Internal AI memory stays in `docs/`.

- [ ] **Add changelogs to `content/changelog/widgets/`**
  - Start versioned changelog entries for significant releases.

---

## Already Done

- [x] App moved to `apps/widgets/`
- [x] `CLAUDE.md` and `AGENTS.md` updated with correct monorepo paths (`../../../knowledge/`)
- [x] Reusable docs migrated from `docs/reusable/` to `knowledge/` (completed 2026-04-23)
- [x] Knowledge files updated with app summary at `knowledge/apps/widgets.md`
