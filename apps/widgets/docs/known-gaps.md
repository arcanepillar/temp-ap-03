# Widget Templates App — Known Gaps

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-05-04`
- Canonical sources: `docs/progress/current-task.md`, `docs/monorepo-integration.md`

## Product Limitations

- Cross-channel placement copy provisions a new BC placement UUID; no cross-channel template
  content sync or coordinated placement management across channels is supported.
- Placement reorder operates within a single `pageTemplate · regionName` group. Moving a
  placement to a different region or page template requires delete and recreate.
- The sandbox preview in the template code panel is a best-effort Handlebars subset (`#if`,
  `#unless`, `#each`, top-level `{{else}}`). It is not a full Handlebars runtime and does not
  execute the Storefront API Query.
- BigCommerce widget schemas support at most one top-level `tab` and one top-level `array`.
  Pasted schemas with multiple tabs are merged into the first tab automatically, which may
  change section ordering.
- Merchant template content (HTML/CSS/JS/query/schema) is stored exclusively in BC. If the BC
  widget template is deleted outside the app, the local `MerchantWidgetTemplate` row becomes
  a dangling reference and the edit flow will return an error from BC.
- Admin template disable deprovisions the BC widget template when the last enabled channel is
  disabled. If BC delete fails (non-404), the template stays enabled locally so merchants can
  retry — no automatic retry or alerting exists.

## Coverage Gaps

- Auth/install flow is not covered by automated tests.
- Drag-drop reorder UI (dnd-kit multi-container integration) is not covered by automated tests.
- Admin panel routes beyond partial-update preservation have limited automated test coverage.
- Billing edge cases (mid-cycle changes, resume from cancelled) are not fully covered.

## Deferred Work

- Platform API integration: install lifecycle sync is wired; cross-app store context still needs
  Platform API read integration.
  Tracked in: [monorepo-integration.md Priority 3](./monorepo-integration.md).
- Per-store deployed version visibility in the merchant UI (merchants currently cannot see if
  their enabled templates are behind the admin source version).
- Placement-level config override UI (`overrideJson` column exists in the DB but the placement
  creation and edit forms do not expose it).
