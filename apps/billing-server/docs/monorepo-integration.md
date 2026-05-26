# Billing Server — Monorepo Integration Todos

Last updated: 2026-04-29

## Context

The `billing-server` app is in the monorepo at `apps/billing-server/`. All implementation phases
from `PLAN.md` are complete. The remaining work is monorepo housekeeping and dev ergonomics.

---

## Priority 1 — npm → pnpm & Workspace Wiring

- [x] **Switch package manager to pnpm**
  - Deleted `package-lock.json`, ran `pnpm install` to generate `pnpm-lock.yaml`.

- [x] **Add to root workspace `package.json` scripts**
  - Added `"dev:billing-server": "pnpm --filter @arcane/billing-server dev"`.

---

## Priority 2 — Developer Experience

- [x] **Add `.env.example`** documenting all supported env vars

- [x] **Add to root workspace README / docs** a section on how to run billing-server for local testing
  - Point `BC_UNIFIED_BILLING_API_URL=http://localhost:4010` in BC app `.env`; the shared billing client normalizes that origin to `/accounts/{partnerAccountUuid}/graphql`

- [x] **Verify prisma config works in monorepo**
  - Verified `prisma.config.ts` from the workspace root with `pnpm --filter @arcane/billing-server exec prisma validate`.
  - Verified TypeScript with `pnpm --filter @arcane/billing-server typecheck`.

---

## Priority 3 — Documentation

- [x] **Create `docs/usage.md`** — how to start the server, what each admin dashboard section does,
  how to simulate trial expiry, renewals, and cancellations

- [x] **Update `knowledge/bigcommerce/unified-billing-api.md`** with gaps and corrections from implementation — done 2026-05-06. Updated items: plan_id mapping via BC_PLAN_ID_* env vars (item 1); 24-hour checkout auto-expiry (item 3); TRIALING fully impl'd, PAST_DUE requires manual admin action (item 4); renewal behavior confirmed — MONTH=30d, ANNUAL=365d, QUARTER=90d, SEMIANNUAL=180d, ONCE=no renewal (item 6); trialDays:0 treated same as omitted by falsy check (item 8); one-sub-per-store not enforced at DB level (item 9); ONCE currentPeriodEnd set once, never renewed (item 10).

---

## Already Done

- [x] All 5 implementation phases complete (see `PLAN.md`)
- [x] `CLAUDE.md` and `AGENTS.md` created with correct monorepo paths
- [x] Knowledge files updated with app summary at `knowledge/apps/billing-server.md`
