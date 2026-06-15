# 13. Platform Sync And Notifications

## Goal

Implement best-effort Platform API sync and notification lifecycle side effects without blocking
core app workflows.

## Why This Exists

The Platform API gives cross-app visibility, billing summaries, usage rollups, and support context.
Notifications improve lifecycle UX. Neither should break install, load, billing, or duplication
when the downstream provider is unavailable.

## Learn Before Coding

- Outbox pattern.
- Dead-letter handling.
- Difference between core transaction and best-effort side effect.
- Notification attempt tracking.

## Files To Create

```txt
apps/duplicator/lib/platform.ts
apps/duplicator/lib/platform-sync.ts
apps/duplicator/src/server/routes/internal-platform-sync.ts
apps/duplicator/lib/services/notifications.ts
packages/platform-client/
packages/notifications/
```

## Outbox Event Types

```txt
install.synced
uninstall.synced
subscription.synced
channel_snapshot.synced
usage_rollup.synced
billing_event.synced
```

## Notification Types

```txt
install.welcome
install.welcome_back
billing.checkout_started
billing.checkout_completed
billing.cancelled
trial.reminder
```

## Acceptance Criteria

- Platform sync uses outbox with attempts and dead-letter state.
- Notification sends create attempt rows.
- Downstream failure does not block core app route.
- Admin can inspect and retry dead letters/notifications.
- `/api/health` does not fail because Platform API or notifications are down.

## Verification

```bash
pnpm --filter duplicator test -- platform-sync
pnpm --filter duplicator test -- billing-notifications
pnpm --filter duplicator test -- internal-routes
```

## Codex Review Questions

- Which side effects are allowed to fail silently for merchants?
- When should an outbox event be dead-lettered?
- What data is safe to send to Platform API?
- How do notifications avoid duplicate first-install emails?

