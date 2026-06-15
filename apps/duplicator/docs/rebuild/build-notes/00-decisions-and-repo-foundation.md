# 00. Decisions And Repo Foundation

## Goal

Create the new monorepo foundation before product code exists. This phase should make the repo
buildable, understandable, and ready for generated apps and shared packages.

## Why This Exists

The app family will grow to 10-20 apps. The repo must make correct patterns easy: shared packages,
clear package exports, app-specific isolation, consistent docs, and Codex-readable rules.

## Learn Before Coding

- Why a monorepo helps shared BigCommerce auth, billing, app shell, and operational tooling.
- Why Turborepo should own cross-package task orchestration from day one.
- Why apps should not import from each other.
- Why package exports matter before publishing.
- Why app docs live under `apps/<app>/docs/` and durable platform reasoning lives in `knowledge/`.

## Inputs

- `AGENTS.md`
- `CLAUDE.md`
- `knowledge/architecture.md`
- `knowledge/working-rules.md`
- `knowledge/bootstrap/new-bigcommerce-app.md`
- `apps/duplicator/docs/rebuild/before-rebuild.md`
- `apps/duplicator/docs/rebuild/target-architecture-contract.md`
- `apps/duplicator/docs/rebuild/bigcommerce-standards-checklist.md`
- `apps/duplicator/docs/rebuild/day-one-readiness.md`
- `apps/duplicator/docs/rebuild/standards-evidence-schema.md`
- `apps/duplicator/docs/rebuild/webhook-lifecycle.md`
- `apps/duplicator/docs/rebuild/marketplace-submission-runbook.md`
- `apps/duplicator/docs/rebuild/index.md`
- `apps/duplicator/docs/rebuild/rebuild-checklist.md`

## Files To Create

```txt
package.json
pnpm-workspace.yaml
turbo.json
tsconfig.base.json
AGENTS.md
CLAUDE.md
knowledge/
apps/duplicator/
packages/
apps/duplicator/docs/readiness/
```

## Implementation Steps

1. Create root pnpm workspace config.
2. Create root `turbo.json` with `dev`, `build`, `migrate`, `lint`, `typecheck`, `test`, and
   `validate` tasks. `build` compiles only; `migrate` applies Drizzle migrations through the
   direct Postgres URL.
3. Create root TypeScript base config.
4. Create root scripts that call Turborepo for lint/typecheck/test/build/validate.
5. Copy and update root agent instructions.
6. Copy the relevant `knowledge/` subset.
7. Create placeholder package directories for shared platform packages.
8. Include `packages/app-validator` so `pnpm validate:app <name>` has a real package boundary from
   the start.
9. Create `apps/duplicator/docs/rebuild/` from the rebuild plan, including the target architecture,
   day-one readiness checklist, standards evidence schema, webhook lifecycle, and Marketplace
   submission runbook.
10. Create initial `apps/duplicator/docs/readiness/` templates for QA matrix, support operations,
    legal/privacy compliance, security questionnaire, release management, Marketplace reviewer
    package, disaster recovery, and enterprise readiness.
11. Add a top-level README explaining the new stack.

## Acceptance Criteria

- `pnpm install` succeeds.
- `pnpm typecheck` runs through Turborepo, even if some app packages are placeholders.
- `turbo.json` encodes the standard lifecycle tasks every app/package must implement.
- `build` and `migrate` are separate tasks and no build script applies migrations.
- Root docs explain the Cloudflare Workers + Hyperdrive + Railway Postgres + R2 target.
- Root docs explain the generic job API, webhook lifecycle, standards evidence file, and
  Marketplace submission gates.
- Root docs explain day-one readiness, generated readiness evidence, and why legal/support/release
  requirements are initial-build scope.
- Agent instructions point Codex to the correct reading order.

## Verification

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm build
```

## Codex Review Questions

- Which files define the repo contract?
- What does Turborepo enforce that pnpm workspaces alone does not?
- Which files are durable knowledge and which are app-specific docs?
- What should never be copied from the old app into the new repo?
- What is the first shared package we should build and why?
