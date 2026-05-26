# Observability Stack — Setup Guide

One-time setup for Sentry, Railway env vars, cron jobs, Axiom log drains, BetterStack,
Cloudflare Web Analytics, and alert monitors. Infra config only — no code changes needed.

---

## 1. Create Sentry Projects

One project per app. All projects live in the same Sentry organisation.

### Steps

1. Log in to [sentry.io](https://sentry.io) → **Settings → Projects → Create Project**
2. Create five projects with these names and platforms:

| Project name | Platform |
|---|---|
| `arcane-platform-api` | Node.js |
| `arcane-duplicator` | Next.js |
| `arcane-widgets` | Next.js |
| `arcane-cms` | Next.js |
| `arcane-website` | Cloudflare Workers |

3. For each project, go to **Settings → Client Keys (DSN)** and copy the DSN. You need it in the next step.

4. For source map upload (enables readable stack traces in production):
   - **Settings → Developer Settings → Internal Integrations → Create New Integration**
   - Or use a project-scoped Auth Token: **Settings → Auth Tokens → Create New Token**
   - Scopes needed: `project:releases`, `org:read`
   - Copy the token — this becomes `SENTRY_AUTH_TOKEN`

> **Grouping note:** `AppError` codes in `OPERATIONAL_CODES` (e.g. `BC_AUTH_FAILED`,
> `BILLING_WEBHOOK_INVALID`) are fingerprinted by code in Sentry so they group cleanly.
> All other errors group by default Sentry logic.

---

## 2. Set Environment Variables on Railway

Set these on each Railway service. Use Railway dashboard:
**Service → Variables → Add Variable**

Or use the Railway CLI:
```bash
railway variables set SENTRY_DSN="..." --service <service-name>
```

### Variables required on every service

| Variable | Value |
|---|---|
| `SENTRY_DSN` | DSN from step 1 for this service's project |
| `SENTRY_ENVIRONMENT` | `production` (staging services: `staging`) |
| `SENTRY_RELEASE` | `${{RAILWAY_GIT_COMMIT_SHA}}` — Railway injects this automatically as a reference variable |
| `SENTRY_AUTH_TOKEN` | Auth token from step 1 — needed during `next build` for source map upload |

> **`SENTRY_RELEASE` as a reference variable:** In the Railway dashboard, set the value to
> `${{RAILWAY_GIT_COMMIT_SHA}}` verbatim — Railway resolves it to the deployed commit SHA at
> build time. This wires Sentry releases to exact commits automatically.

### Additional variables per service

**duplicator and widgets only:**

| Variable | Value |
|---|---|
| `CRON_SECRET` | A random secret string — generate with `openssl rand -base64 32` |

Use the **same** `CRON_SECRET` value on both services. The rollup cron job reads it from the
`Authorization: Bearer <CRON_SECRET>` header.

**website only:**

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_CF_BEACON_TOKEN` | Cloudflare Web Analytics token — see section 6 |

> `NEXT_PUBLIC_*` variables must be set in the Cloudflare Workers environment, not just the
> build step. Set it in both `wrangler.jsonc` (`[vars]`) and in the Cloudflare dashboard under
> Workers & Pages → your website worker → Settings → Variables.

---

## 3. Set Up Railway Cron Jobs

The rollup endpoints aggregate `AppEvent` rows daily and post usage metrics to Platform API.
They must run once per day, after midnight UTC.

### Create cron jobs in Railway

Railway supports cron jobs natively on any service. Set them up in the Railway dashboard:
**Service → Settings → Cron Jobs → Add Cron Job**

Or deploy a dedicated Railway cron service with a shell script.

#### Option A — Railway HTTP cron (simplest)

Railway can call an HTTP endpoint on a schedule. For each app:

**Duplicator:**
- URL: `https://<duplicator-url>/api/internal/rollup`
- Method: `POST`
- Schedule: `5 0 * * *` (00:05 UTC daily — processes the previous complete day)
- Headers: `Authorization: Bearer <CRON_SECRET>`

**Widgets:**
- URL: `https://<widgets-url>/api/internal/rollup`
- Method: `POST`
- Schedule: `10 0 * * *` (00:10 UTC daily — stagger slightly to avoid simultaneous DB load)
- Headers: `Authorization: Bearer <CRON_SECRET>`

#### Option B — Railway cron service

If Railway HTTP cron is unavailable on your plan, deploy a small cron container:

```dockerfile
FROM curlimages/curl:latest
CMD while true; do sleep 86400; done
```

With a `railway.toml` that runs `curl -X POST -H "Authorization: Bearer $CRON_SECRET" $ROLLUP_URL` via a cron schedule.

### Backfilling a missed day

Both endpoints accept an optional `?date=YYYY-MM-DD` parameter and are idempotent:

```bash
curl -X POST \
  "https://<duplicator-url>/api/internal/rollup?date=2026-05-06" \
  -H "Authorization: Bearer <CRON_SECRET>"
```

---

## 4. Add Axiom Log Drains

Each Railway service streams stdout logs to Axiom via a log drain. No SDK, no code changes.

### Prerequisites

- Axiom account with five datasets created (see naming below)
- Axiom API token with ingest permissions: **Settings → API Tokens → New API Token → Ingest**

### Create Axiom datasets

In the Axiom dashboard: **Datasets → New Dataset**

Create these five:

| Dataset name | Receives logs from |
|---|---|
| `arcane-platform-api` | platform-api |
| `arcane-duplicator` | duplicator |
| `arcane-widgets` | widgets |
| `arcane-cms` | cms |
| `arcane-website` | website (Cloudflare Logpush — see below) |

### Add Railway log drains

For each of the four Railway services (platform-api, duplicator, widgets, cms):

1. Railway dashboard → **Service → Settings → Observability → Log Drains → Add Drain**
2. Select drain type: **HTTP**
3. Configure:
   - **Endpoint:** `https://api.axiom.co/v1/datasets/<dataset-name>/ingest`
   - **Headers:**
     ```
     Authorization: Bearer <AXIOM_API_TOKEN>
     Content-Type: application/x-ndjson
     ```
4. Save and verify: deploy a test request, then check Axiom → Datasets → `arcane-<service>` for log events

> **Structured logs:** Pino writes JSON to stdout. Axiom will parse the JSON fields automatically.
> Key fields: `level`, `time`, `service`, `msg`, `storeHash`, `requestId`.

### Add Cloudflare Logpush (website)

> **Check your Cloudflare plan first.** Workers Logs Logpush requires a paid Cloudflare plan
> (Pro or higher). If unavailable, skip this step — Sentry covers website errors.

If available:

1. Cloudflare dashboard → **Analytics & Logs → Logpush → Create a Logpush job**
2. Select **Workers trace events**
3. Select your website Worker
4. Destination: **HTTP**
   - URL: `https://api.axiom.co/v1/datasets/arcane-website/ingest`
   - Headers: `Authorization: Bearer <AXIOM_API_TOKEN>`, `Content-Type: application/json`
5. Fields to include: `Event`, `Outcome`, `Exceptions`, `Logs`, `ScriptName`, `EventTimestampMs`

---

## 5. Set Up BetterStack Uptime Monitors

BetterStack polls the `/api/health` endpoints every minute. No Sentry or Axiom needed here.

### Prerequisites

- BetterStack account (Uptime plan)

### Create monitors

BetterStack dashboard → **Uptime → New monitor** for each row:

| Display name | URL | Check interval |
|---|---|---|
| Platform API | `https://<platform-api-url>/healthz` | 1 min |
| Duplicator | `https://<duplicator-url>/api/health` | 1 min |
| Widgets | `https://<widgets-url>/api/health` | 1 min |
| CMS | `https://<cms-url>/api/health` | 1 min |
| Website | `https://arcanepillar.com/` | 5 min |

Settings for each:
- **Expected status:** 200
- **Confirmation period:** 1 min (avoids flapping alerts on single-check blips)
- **Alert after:** 1 failed check (or 2 for website)
- **Recovery after:** 1 successful check

Replace `<url>` placeholders with the actual Railway public domains from **Railway → Service → Settings → Networking → Public Domain**.

### Set up escalation

BetterStack → **On-call → Policies → Create policy**

Suggested escalation:
1. Email immediately on failure
2. Slack notification after 2 min (configure BetterStack → Integrations → Slack)
3. PagerDuty after 5 min if still down (optional)

### Create the status page

BetterStack dashboard → **Status Pages → New Status Page**

- **Name:** Arcane & Pillar
- **Subdomain / custom domain:** `status.arcanepillar.com`
  - Add CNAME: `status.arcanepillar.com` → `statuspage.betteruptime.com` in your DNS
- **Add all five monitors** as components
- **Incident templates:** create one for "Scheduled maintenance" and one for "Service disruption"

### Add status page link to website footer

Once the status page URL is live, add it to the footer in
[apps/website/app/layout.tsx](../../apps/website/app/layout.tsx):

```tsx
{
  title: 'Company',
  links: [
    { href: 'https://status.arcanepillar.com', label: 'System Status' },
  ],
},
```

---

## 6. Set Cloudflare Web Analytics Token

Cloudflare Web Analytics tracks page views and Web Vitals for the marketing website.
No cookies, no personal data — fully privacy-first.

### Get the beacon token

1. Cloudflare dashboard → **Web Analytics → Add a site**
2. Select your website zone or add the hostname manually
3. Copy the **JavaScript snippet** — the token is the `token` value in the `data-cf-beacon` attribute

### Set the environment variable

Set `NEXT_PUBLIC_CF_BEACON_TOKEN` in two places:

**1. Cloudflare Workers environment** (so the variable is available at runtime):

In `apps/website/wrangler.jsonc`, add under `[vars]`:
```json
"NEXT_PUBLIC_CF_BEACON_TOKEN": "your-token-here"
```

Or set it in the Cloudflare dashboard:
**Workers & Pages → your website worker → Settings → Variables and Secrets → Add variable**

**2. Railway / local build** (if building locally or via Railway for preview):
```bash
NEXT_PUBLIC_CF_BEACON_TOKEN=your-token-here
```

Once deployed, verify in the browser: open DevTools → Network → filter for `beacon.min.js` —
it should load after page interactive. Cloudflare Web Analytics shows data within a few hours.

---

## 7. Configure Axiom Alert Monitors

Wait 24–48 hours after deploying with log drains active before configuring monitors.
This lets you see real baseline traffic and set sensible thresholds.

Axiom dashboard → **Monitors → New Monitor**

| Monitor | APL query | Window | Threshold | Notify |
|---|---|---|---|---|
| 5xx spike | `['arcane-duplicator'] \| where status >= 500 \| summarize count() by bin_auto(_time)` | 5 min | >5 events | Slack + email |
| Auth failures | `['arcane-duplicator'] \| where url contains "/api/auth" and status >= 400` | 5 min | any | email |
| Load failures | `['arcane-duplicator'] \| where url contains "/api/load" and status >= 400` | 5 min | any | email |
| Billing route failures | `['arcane-duplicator'] \| where url contains "/api/billing" and status >= 400` | 5 min | any | email |
| Duplication failure rate | `['arcane-duplicator'] \| where msg contains "duplication.failed"` | 15 min | >5% of starts | Slack |
| DB readiness failure | `['arcane-duplicator'] \| where url contains "/api/ready" and status == 503` | immediate | any | PagerDuty |
| Platform API 401s | `['arcane-platform-api'] \| where url contains "/internal" and status == 401` | 5 min | any | email |

Create equivalent monitors in `arcane-widgets` for widget-specific routes.

> **Tip:** Start with email-only alerts for the first week. Once you understand normal traffic
> patterns, move high-severity alerts to Slack and critical ones to PagerDuty.

---

## Verification Checklist

After completing all steps above, confirm each system is working:

- [ ] Sentry: trigger a test error by temporarily throwing in a route handler — verify it appears in the project dashboard
- [ ] Source maps: Sentry stack traces should show original TypeScript source, not minified JS
- [ ] Axiom: make a request to each service — log lines should appear in the correct dataset within 30 seconds
- [ ] BetterStack: all five monitors show green; test by temporarily taking a service down
- [ ] Status page: visible at `status.arcanepillar.com`, reflects monitor state
- [ ] Cron jobs: check Railway logs the morning after deployment for rollup endpoint calls
- [ ] Platform API metrics: `GET /internal/metrics` should return non-empty data after first rollup runs
- [ ] CF Web Analytics: wait 24h then check Cloudflare dashboard for page view data
- [ ] SENTRY_RELEASE: in Sentry → Releases, confirm the latest release shows the correct commit SHA
