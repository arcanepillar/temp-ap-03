# Shared Tooling

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: 2026-05-04

## Goal

Consistent TypeScript and ESLint configuration across all packages and apps. Packages that emit
compiled output so the source/dist contract is explicit and compiler settings cannot drift silently.

---

## T2-2 — Root `tsconfig.base.json`

A shared TypeScript base config that all packages and apps extend. Prevents compiler setting drift.

**Checklist:**

- [x] Create `tsconfig.base.json` at repo root:

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "skipLibCheck": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "esModuleInterop": true
  }
}
```

- [x] Update each package's `tsconfig.json` to add `"extends": "../../tsconfig.base.json"`
- [x] Update each app's `tsconfig.json` to add `"extends": "../../tsconfig.base.json"` — apps
  may need to override `module`/`moduleResolution` for Next.js App Router compatibility
- [x] Verify `pnpm -r typecheck` passes across the full workspace

Note: apps explicitly disable declaration output while packages inherit declaration defaults for
the `dist/` build pipeline.

For Hono/Vite apps that run source files through `tsx`, tsconfig `paths` entries must resolve to
runtime JavaScript modules. Do not map runtime imports such as `react`, `react/jsx-runtime`, or
workspace packages such as `@arcane/ui` to `@types/*` or package `*.d.ts` declaration files; `tsx`
applies those aliases at runtime and will try to execute the `.d.ts` file. TypeScript already
discovers React and workspace package types through normal package metadata without declaration-file
`paths` overrides.

---

## T2-1 — Package Build Steps

All packages now emit compiled output to `dist/` and expose that output through package metadata.
Root `typecheck` and `test` scripts build packages first so clean local runs do not depend on
stale generated files.

**Checklist:**

- [x] Complete T2-2 (add `tsconfig.base.json`) first
- [x] For each package in `packages/`:
  - [x] Update `tsconfig.json` to extend `../../tsconfig.base.json` and set `"outDir": "dist"`
  - [x] Add `"build": "tsc --project tsconfig.json"` script to `package.json`
  - [x] Add `"prepublishOnly": "pnpm build"` to `package.json`
  - [x] Update `"main"` → `"dist/index.js"` and `"types"` → `"dist/index.d.ts"` in `package.json`
- [x] Add `dist/` and `*.tsbuildinfo` to root `.gitignore`
- [x] Verify `@arcane/duplicator` and `@arcane/widgets` typecheck/test after the switch
- [x] Add `pnpm build:packages` as a pre-step in CI before type-check/test

---

## T2-3 — Shared ESLint Config Package

Apps now share `@arcane/eslint-config`, with app-local files only declaring additional ignores or
rule overrides. CMS keeps relaxed TypeScript rules because generated/Payload-facing code still
needs a softer migration path.

**Checklist:**

- [x] Create `packages/eslint-config/` with `package.json`:
  ```json
  { "name": "@arcane/eslint-config", "version": "0.1.0", "private": true }
  ```
- [x] Add `index.mjs` — base/shared config exports
- [x] Add `nextjs.mjs` — extends Next core web vitals + TypeScript config
- [x] Update each app's `eslint.config.mjs` to extend `@arcane/eslint-config/nextjs`
- [x] Verify `pnpm -r lint` passes after migration

**Rules to centralize:**
- Next core web vitals
- Next TypeScript defaults
- CMS-specific relaxed TypeScript warnings through `relaxedTypeScriptRules`
