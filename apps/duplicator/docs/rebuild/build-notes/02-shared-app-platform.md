# 02. Shared App Platform

## Goal

Create the shared platform kernel packages that future apps will use instead of copying Duplicator
runtime wiring by hand.

## Why This Exists

The second app should not reinvent auth, request IDs, route guards, error envelopes, job scaffolds,
admin diagnostics, env contracts, readiness evidence, or runtime setup. This phase keeps
app-specific code focused on product workflows.

## Learn Before Coding

- What belongs in `@arcane/bigcommerce-app-kit`.
- What must stay app-specific.
- Why package public exports matter.
- Why generated apps should run before product routes exist.

## Packages To Create

```txt
packages/bigcommerce-app-kit/
packages/app-config/
packages/env/
packages/app-validator/
packages/api-contracts/
packages/db-runtime/
packages/storage/
packages/jobs/
packages/metrics/
packages/webhooks/
```

## Implementation Steps

1. Create package manifests and build configs.
2. Add strict exports maps.
3. Add placeholder public APIs with tests.
4. Add shared Hono app factory types.
5. Add request ID middleware contract.
6. Add standard JSON/error response contract.
7. Add env contract helpers.
8. Add feature registry helpers.
9. Add app manifest schema.
10. Add standards evidence schema and `docs/standards.evidence.json` template.
11. Add day-one readiness template generation for `docs/readiness/`.
12. Add webhook manifest/registration/delivery/replay contract stubs.
13. Add `pnpm validate:app <name>` placeholder.

## App-Kit Must Own

- middleware order
- request ID middleware
- JSON/error envelopes
- app config injection
- internal cron guard
- protected action wrapper
- admin auth primitives
- job route conventions
- OAuth state helper contracts
- webhook lifecycle contracts
- provider diagnostics
- standards evidence validation hooks
- day-one readiness template generation and validation hooks

## App-Kit Must Not Own

- Duplicator product workflows
- billing catalog values
- feature UI
- app-specific Drizzle migrations
- BigCommerce action step implementations

## Acceptance Criteria

- Packages build independently.
- Apps import only from package exports.
- App-kit can create a Hono app with health and ready routes.
- Validation can load `arcane.app.config.ts`.
- Validation can read generated standards evidence and fail on missing required evidence.
- Validation can read generated readiness evidence and fail on missing launch-blocking categories.
- Webhook contracts can be generated from the app manifest when webhooks are declared.

## Verification

```bash
pnpm --filter @arcane/bigcommerce-app-kit build
pnpm --filter @arcane/app-config test
pnpm --filter @arcane/env test
pnpm --filter @arcane/app-validator test
pnpm --filter @arcane/webhooks test
pnpm -r typecheck
```

## Codex Review Questions

- Which platform behavior should every app get automatically?
- Which parts would be dangerous to put in shared code?
- How does a generated app prove the shared platform works before product code exists?
