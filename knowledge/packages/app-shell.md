# Package: @arcane/app-shell

- Package name: `@arcane/app-shell`
- Location: `packages/app-shell/`
- Entry: `packages/app-shell/src/index.tsx`
- Status: active

## Purpose

Shared React provider for embedded-app shell state: active channel, plan data, and URL-based initial
channel parsing.

## Consumers

- `apps/duplicator`
- `apps/widgets`

## Boundaries

- The package owns generic state plumbing only.
- App headers, navigation, plan badges, channel selectors, and feature cards remain app-local.

## Test Coverage

- [x] Vitest/jsdom coverage added for:
  - Channel ID parsing from URL search params on initial mount
  - Plan state propagation to child components via context
  - Re-render behavior when the active channel changes
