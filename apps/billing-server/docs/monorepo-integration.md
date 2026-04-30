# Billing Server — Monorepo Integration Todos

Last updated: 2026-04-29

## Context

The `billing-server` app is in the monorepo at `apps/billing-server/`. All implementation phases
from `PLAN.md` are complete. The remaining work is monorepo housekeeping and dev ergonomics.

---

## Priority 1 — npm → pnpm & Workspace Wiring

- [ ] **Switch package manager to pnpm**
  - App currently has `package-lock.json`. Delete it, run `pnpm install` to generate `pnpm-lock.yaml`.

- [ ] **Add to root workspace `package.json` scripts**
  - Add `"dev:billing": "pnpm --filter billing-server dev"` for convenience.

---

## Priority 2 — Developer Experience

- [ ] **Add `.env.example`** documenting all supported env vars:
  - `PORT` (default 4010)
  - `APPLICATION_ID`
  - `WEBHOOK_TARGET_URL`
  - `WEBHOOK_SIGNING_SECRET`

- [ ] **Add to root workspace README / docs** a section on how to run billing-server for local testing
  - Point `BC_UNIFIED_BILLING_API_URL=http://localhost:4010/graphql` in BC app `.env`

- [ ] **Verify prisma config works in monorepo**
  - Check `prisma.config.ts` paths are correct relative to new location in `apps/billing-server/`

---

## Priority 3 — Documentation

- [ ] **Create `docs/usage.md`** — how to start the server, what each admin dashboard section does,
  how to simulate trial expiry, renewals, and cancellations

- [ ] **Update `knowledge/bigcommerce/unified-billing-api.md`** with any gaps or corrections
  discovered during implementation. Mark previously "unconfirmed" items as confirmed or not.

---

## Already Done

- [x] All 5 implementation phases complete (see `PLAN.md`)
- [x] `CLAUDE.md` and `AGENTS.md` created with correct monorepo paths
- [x] Knowledge files updated with app summary at `knowledge/apps/billing-server.md`
