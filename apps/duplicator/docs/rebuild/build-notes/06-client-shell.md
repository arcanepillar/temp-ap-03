# 06. Client Shell

## Goal

Build the embedded React shell: SDK initialization, app navigation, active channel state, plan
state, billing banner, and route layout.

## Why This Exists

Every feature page depends on app context, selected channel, plan, billing status, and consistent
navigation. The shell should make workflows ergonomic without becoming the authorization layer.

## Learn Before Coding

- BigCommerce app SDK initialization.
- Why internal links must preserve `context` and `channel`.
- Difference between UI gates and server-side gates.
- How SWR cache keys should include store/channel context.
- How the app behaves inside the BigCommerce iframe at narrow widths, with browser refresh, and
  with cookies disabled.

## Files To Create

```txt
apps/duplicator/src/client/main.tsx
apps/duplicator/src/client/App.tsx
apps/duplicator/context/session.tsx
apps/duplicator/context/app-shell.tsx
apps/duplicator/src/client/features/layout.tsx
apps/duplicator/hooks/
```

## Shell Data APIs

```txt
GET /api/session
GET /api/plan
GET /api/billing/status
GET /api/bc/channels
GET /api/platform/context
```

## Implementation Steps

1. Mount React once.
2. Read bootstrap bearer token.
3. Initialize BigCommerce SDK after mount.
4. Create API client that injects bearer token.
5. Add session provider.
6. Add app shell provider.
7. Add navigation helper preserving context/channel.
8. Add layout, nav, header, billing banner, and launch-required route.
9. Add iframe-safe scroll or dynamic iframe resizing behavior.
10. Add support-safe request ID display for failed actions.
11. Add app version, support link, pending checkout state, scheduled billing state, and active job
    progress where useful.

## Acceptance Criteria

- App renders inside BigCommerce iframe.
- Internal navigation preserves context/channel.
- Browser refresh, direct deep links, and back/forward navigation preserve or recover app context.
- 401 responses route to launch-required state.
- UI plan gates are consistent with feature registry.
- No client component receives BigCommerce access token.
- UI works in desktop iframe, narrow iframe, cookies-disabled browsers, and text scaling modes.
- Text does not overlap, overflow, or become clipped in navigation, banners, buttons, tables, or
  error states.

## Verification

```bash
pnpm --filter duplicator test -- components
pnpm --filter duplicator test -- hooks
pnpm --filter duplicator test:e2e -- shell
```

## Codex Review Questions

- Which state belongs in global providers?
- Which state should stay inside feature pages?
- Why are UI gates insufficient for security?
- How does the fetch wrapper attach auth?
