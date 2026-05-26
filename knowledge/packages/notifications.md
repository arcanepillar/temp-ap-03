# @arcane/notifications

Shared notification package used by `apps/duplicator` and `apps/widgets`. Provides typed clients for transactional email (Resend) and CRM sync (Brevo). Both clients are optional — all calls are no-ops when the corresponding env vars are absent.

See ADR: `knowledge/decisions/0006-notifications.md`

## API

### Email client

```ts
import { createEmailClient } from '@arcane/notifications'

const emailClient = createEmailClient({ apiKey: RESEND_API_KEY, from: FROM_EMAIL })
// Returns null if apiKey or from is absent — callers must null-check

await emailClient.sendWelcome({ to, appName, ownerName? })
await emailClient.sendGoodbye({ to, appName, ownerName? })
await emailClient.sendTrialStarted({ to, appName, trialEndsAt, ownerName? })
await emailClient.sendPlanUpgraded({ to, appName, newTier, currentPeriodEnd?, ownerName? })
await emailClient.sendPaymentFailed({ to, appName, ownerName? })
await emailClient.sendSubscriptionCancelled({ to, appName, ownerName? })
```

### Trial reminder (cron)

The `sendTrialReminder` email method targets merchants whose trials end within 3 days. It is
called from `app/api/internal/trial-reminders/route.ts` (POST, CRON_SECRET auth) in each app.
The route is idempotent: `Plan.lastTrialReminderSentAt` is stamped after a successful send so
re-runs skip already-notified stores.

Railway cron setup (one service per app):
1. In the Railway project, add a Cron service.
2. Set the schedule to daily: `0 9 * * *` (9 AM UTC).
3. Set the command to:
   ```
   curl -s -X POST https://<app-domain>/api/internal/trial-reminders \
     -H "Authorization: Bearer $CRON_SECRET" \
     -H "Content-Type: application/json"
   ```
4. Set `CRON_SECRET` as a shared variable in the Railway project (same value as the app service).

### CRM client

```ts
import { createCrmClient } from '@arcane/notifications'

const crmClient = createCrmClient({
  apiKey: BREVO_API_KEY,
  attributePrefix: 'DUPLICATOR',   // or 'WIDGETS'
  listIds: { active, trialing, churned },
})

await crmClient.upsertActiveInstall({ email, isFirstInstall, installedAt, ownerName? })
await crmClient.markChurned({ email, uninstalledAt })
await crmClient.updateTrialing({ email, trialEndsAt, tier })
await crmClient.updatePlanTier({ email, tier })
```

## Environment Variables

Set in each app's `.env` (and Railway service env). All optional — omit to disable.

```env
# Resend
RESEND_API_KEY=re_...
NOTIFICATIONS_FROM_EMAIL=noreply@arcanepillar.com

# Brevo
BREVO_API_KEY=xkeysib-...
BREVO_LIST_ID_ACTIVE=        # numeric list ID
BREVO_LIST_ID_TRIALING=
BREVO_LIST_ID_CHURNED=
```

## Brevo Setup (one-time, before first deploy)

Custom contact attributes **must be pre-created** in the Brevo dashboard (Settings → Contacts → Attributes) before the CRM client is deployed. Brevo returns HTTP 400 on first write if an attribute does not exist.

**Duplicator attributes**: `DUPLICATOR_STATUS` (Text), `DUPLICATOR_PLAN_TIER` (Text), `DUPLICATOR_INSTALLED_AT` (Date), `DUPLICATOR_FIRST_INSTALL_AT` (Date), `DUPLICATOR_UNINSTALLED_AT` (Date), `DUPLICATOR_TRIAL_ENDS_AT` (Date)

**Widgets attributes**: `WIDGETS_STATUS` (Text), `WIDGETS_PLAN_TIER` (Text), `WIDGETS_INSTALLED_AT` (Date), `WIDGETS_FIRST_INSTALL_AT` (Date), `WIDGETS_UNINSTALLED_AT` (Date), `WIDGETS_TRIAL_ENDS_AT` (Date)

Also create three lists per app in Brevo (Active Installs, Trialing, Churned) and record their numeric IDs as the `BREVO_LIST_ID_*` env vars.

**Resend**: verify the sending domain for `NOTIFICATIONS_FROM_EMAIL` in the Resend dashboard before first deploy.

## Build

```bash
pnpm --filter @arcane/notifications build
pnpm --filter @arcane/notifications test
```

## Swapping Providers

App code never imports Resend or Brevo directly. To swap providers, update only `src/email/client.ts` (and templates if needed) or `src/crm/client.ts`. No app-level code changes required.
