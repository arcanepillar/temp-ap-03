# Canvas V2 — Agent Operating Notes

> You are in `apps/canvas-v2/`. Knowledge is at `../../knowledge/`.

## Read First

1. `../../knowledge/architecture.md`
2. `../../knowledge/working-rules.md`
3. Task-filtered BigCommerce docs from the root `AGENTS.md`

## App Summary

Clean-slate BigCommerce embedded app for visual content editing. The app shell owns auth, billing,
targets, channels, BigCommerce API routes, and persistence. The editor UI/functionality lives in
`../../packages/canvas-editor`.

## Constraints

- Do not modify `apps/canvas` while working on Canvas V2 unless explicitly requested.
- BigCommerce tokens stay server-side.
- Plan limits apply to target creation/publish counts, not editor access.
- `canvas-v2` is the development app slug.
