# Testing Strategy

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`
- Seed source: `apps/duplicator/__tests__/**`, `apps/duplicator/docs/reusable/template/testing-strategy.md`

## Default Commands

- `npm run test`
- `npm run test:coverage`
- `npm run lint`

## Minimum Coverage Expectations

For a production-minded solo app, cover these first:

- auth/session helpers
- billing pricing and change classification
- webhook reconciliation
- server-side entitlement checks
- domain service logic with high branching
- DB helpers that encode business rules

## Client-Side Coverage Defaults

Use focused tests for:

- hooks that construct important API keys or mutation behavior
- small shared UI components with logic
- utility-heavy editor helpers

Avoid starting with brittle full-app UI tests if the product surface is still changing quickly.

## Practical Validation

- docs/config/light refactors: `npm run lint`
- billing, duplication, or entitlement logic: `npm run test` and `npm run lint`
- route/UI changes: lint plus manual embedded smoke test
- only run full build when DB-affecting validation is intentional

## Current Bias

This workspace defaults to strong service-layer and route-handler coverage before broad end-to-end
UI coverage. That matches the highest-risk areas in BigCommerce embedded SaaS apps:

- auth
- billing
- persistence
- webhook handling

## Risks

- auth flow often remains under-tested unless made an explicit priority
- embedded iframe behavior still needs manual smoke testing even with good unit coverage
