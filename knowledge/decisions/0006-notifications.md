# ADR-0006: @arcane/notifications — Lifecycle Emails and CRM Sync

- Scope: `workspace-shared`
- Status: `accepted`
- Date: `2026-05-08`

## Context

Both `apps/duplicator` and `apps/widgets` have identical lifecycle hooks (install, uninstall, billing webhooks) with no email or CRM integration. Adding notifications independently in each app would create character-for-character duplication.

## Decision

Create `packages/notifications` (`@arcane/notifications`) as a shared package following the `@arcane/platform-client` pattern:

- **Transactional email**: Resend SDK + React Email templates
- **CRM sync**: Brevo REST API (no official Node SDK — use `fetch`)
- **Pattern**: Typed factory functions (`createEmailClient`, `createCrmClient`), no-op if env vars absent, fire-and-forget at call sites

## Key Design Rules

1. **Notification clients are independent of Platform API.** `RESEND_API_KEY` may be set without `PLATFORM_API_URL`. Do not put notification calls behind the Platform API null guard.

2. **Transition guards on billing events.** `sendBillingLifecycleNotification` compares `oldStatus`/`oldTier` vs `newStatus`/`newTier` before dispatching. Same-status/same-tier webhook redeliveries are silently skipped.

3. **`ownerEmail` lookup order for billing events**: local DB (`Store.adminId → User.email`) first; Platform API fallback if local lookup returns null.

4. **Never sync on `source === 'load'`**. Load fires on every app open. Only sync on `'install'` source.

5. **Sanitized error logging**. Catch blocks log the operation name only — never email addresses or API keys.

6. **V1 scope boundary**: No persistent retry queue, no outbox, no trial-ending-soon cron. All sends are best-effort with 3 s timeouts.

## Per-app Brevo Attributes

Brevo uses per-app contact attributes (`DUPLICATOR_STATUS`, `WIDGETS_STATUS`, etc.) rather than per-app lists. A merchant with both apps installed maps to one Brevo contact with separate attribute namespaces. **Custom attributes must be manually pre-created in the Brevo dashboard before first deploy** — Brevo returns HTTP 400 on first write if an attribute does not exist.

## Phase 2 (deferred)

Trial-ending-soon reminders require a scheduled cron job and a `lastTrialReminderSentAt` field on `SubscriptionSnapshot`. Do not put `node-cron` inside `platform-api` — that conflicts with keeping platform-api a narrow data gateway. Implement as a Railway cron service when needed.

## Consequences

- Single place to update email copy, template design, or swap providers (Resend → Postmark, Brevo → Klaviyo)
- App code only calls typed methods (`sendWelcome`, `upsertActiveInstall`) — zero provider SDK imports in app code
- Notification failures never block BigCommerce lifecycle responses
