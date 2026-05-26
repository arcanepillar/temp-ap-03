# CI/CD Pipeline

- Scope: `workspace-shared`
- Status: `partially implemented`
- Last reviewed: 2026-05-04

## Goal (T1-4)

Automated checks run on every pull request and push to `main`. A broken shared package change
should never reach `main` undetected.

## Setup Checklist

- [x] Create `.github/workflows/ci.yml`
- [x] Install: `pnpm install --frozen-lockfile` — validates lockfile integrity
- [x] Package build: `pnpm build:packages` — emits shared package `dist/` before app checks
- [x] Typecheck: `pnpm -r typecheck` — fails on any TS error across all apps and packages
- [x] Lint: `pnpm -r lint` — fails on any lint violation
- [x] Test: `pnpm -r test` — runs Vitest suites in all packages and apps that have a `test` script
- [x] Skip `pnpm -r build` in CI — the build script runs `prisma migrate deploy` (side-effectful)
- [ ] Protect the `main` branch: require CI green before merge

## Current Implementation

The CI workflow provisions Postgres for CMS integration/E2E tests, sets required CMS env vars,
installs Chromium for Playwright, builds packages, and then runs typecheck, lint, and test. Branch
protection must be enabled in GitHub repository settings.

## Workflow Shape

```yaml
# .github/workflows/ci.yml
name: CI
on:
  push:
    branches: [main]
  pull_request:
jobs:
  check:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10.33.2
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter @arcane/cms exec playwright install --with-deps chromium
      - run: pnpm build:packages
      - run: pnpm -r typecheck
      - run: pnpm -r lint
      - run: pnpm -r test
```

## Notes

- `pnpm build` in both BC apps runs `prisma migrate deploy` before `next build`. Never run this
  in CI against a real database without intentional migration orchestration.
- Future: add per-app deploy workflows triggered on `main` push for Railway (BC apps, CMS) and
  Cloudflare (website).
- Future: add Prisma migration lint (detect destructive migrations) as a separate CI step.
- Future: add `pnpm --filter @arcane/website build` to CI once the website deploy is live, since
  it has no DB side-effects.
