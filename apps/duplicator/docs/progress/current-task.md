# Current Task

## Goal
Simplify the page-duplicator app by removing widget preview and cross-channel duplication,
dropping the billing drawer in favor of the routed billing page, and hardening the server routes
so the same-channel-only workflow is enforced cleanly.

## Status
**Complete.**

## What Changed

### Product Shape

- Removed the widget preview feature from the runtime UI and API surface.
- Disabled cross-channel duplication. The app now creates pages and publishes content only in the
  selected channel, and same-page rearrange/save also stays within that channel.
- Removed the billing drawer and kept the routed billing page as the only billing surface.

### Server Hardening

- Added shared positive-integer parsing in `lib/http.ts` and used it in route handlers that
  previously accepted loose numeric input.
- Added `lib/services/channel-access.ts` to centralize plan-aware channel entitlement checks.
- Enforced covered-channel checks in duplicate, page list/create, snapshot, restore, history-adjacent,
  and layout import/export routes.
- Fixed billing return handling so completed or stale return URLs do not reapply outdated
  billing-change state.
- Expanded paid billing-status handling so `TRIALING` counts as paid access and `PAST_DUE` is mapped
  explicitly instead of falling through.

### UI / Workflow Cleanup

- Removed destination-channel selection from the duplicate flow.
- Removed preview buttons, preview panels, preview modal code, and the preview feature flag.
- Removed billing drawer component code and updated comments/copy to point to the billing page.
- Renamed the feature-home compare copy away from "Diff & Preview" to match the removed feature.

### Notes Preserved For Future Reuse

- Historical preview implementation details remain in the deep-dive docs as removed/deferred notes.
  The old stack was:
  - `/api/bc/widget-preview`
  - `hooks/use-widget-preview.ts`
  - `widget-preview-panel.tsx` / `preview-modal.tsx`
  - client-side build flag `NEXT_PUBLIC_ENABLE_INLINE_WIDGET_PREVIEW`
- Historical cross-channel implementation notes also remain in deep-dive docs. The old shape used
  `destChannelId` through the duplicate route so destination snapshot, publish, restore, and SEO
  work could target a different channel than the source.

## Tests Added Or Updated

- Added duplicate-route coverage for:
  - rejecting cross-channel requests
  - creating/publishing new pages in the selected channel only
- Updated billing return tests for:
  - `TRIALING` subscriptions
  - replayed completed checkout returns

## Validation

- `npm run lint`
- `npm run test` -> 13 files, 171 tests passed

## Follow-On Notes

- Deep-dive docs were adjusted so removed preview/cross-channel behavior is kept as implementation
  reference without reading like current product behavior.
