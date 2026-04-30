# BigCommerce Page Duplicator

A BigCommerce embedded app that lets merchants copy widget layouts between pages, templates, and channels.

---

## Plans

| Plan        | Price   | Duplications | Channels | Selective Copy | History |
|-------------|---------|--------------|----------|----------------|---------|
| **Free**    | $0      | 5 total      | 1        | —              | —       |
| **Starter** | $19/mo  | Unlimited    | 1 + add-ons | —           | ✓       |
| **Pro**     | $49/mo  | Unlimited    | 1 + add-ons | ✓ + drag-drop | ✓    |

Additional channels: **50% of the base plan rate per extra channel** (Starter +$9.50/mo, Pro +$24.50/mo).

---

## Stack

- **Next.js 16** (App Router) · **React 19** · **TypeScript**
- **Prisma 7** + PostgreSQL (Railway)
- **Tailwind CSS v4** + shadcn/radix-nova
- **SWR** for client data fetching
- **@dnd-kit** for drag-and-drop (Pro plan)
- **BigCommerce Unified Billing** for subscriptions

---

## Prerequisites

- Node.js 20+
- PostgreSQL database (Railway, Supabase, Neon, etc.)
- A BigCommerce Developer Portal account
- A BigCommerce sandbox store for testing

---

## Setup

### 1. Clone and install

```bash
git clone <repo-url>
cd page-duplicate
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

| Variable | Where to find it |
|---|---|
| `CLIENT_ID` | BC Developer Portal → My Apps → your app → Client ID |
| `CLIENT_SECRET` | BC Developer Portal → My Apps → your app → Client Secret |
| `AUTH_CALLBACK` | Your public URL + `/api/auth` (use ngrok for local dev) |
| `JWT_KEY` | Any 32+ character random string |
| `TOKEN_ENCRYPTION_KEY` | 32-byte base64 string: `openssl rand -base64 32` |
| `DATABASE_URL` | PostgreSQL connection string |
| `BC_PLAN_ID_STARTER` | BC Developer Portal → app → Billing → Starter plan ID |
| `BC_PLAN_ID_PRO` | BC Developer Portal → app → Billing → Pro plan ID |
| `BC_PLAN_ID_PLUS` | BC Developer Portal → app → Billing → Plus plan ID |
| `BC_APPLICATION_ID` | BC Developer Portal → app → App ID used by Unified Billing |
| `BC_PARTNER_ACCOUNT_UUID` | BigCommerce partner account UUID for the Account GraphQL API |
| `BC_ACCOUNT_API_TOKEN` | Account-level API token used for Unified Billing GraphQL calls |
| `BC_UNIFIED_BILLING_API_URL` | Optional local override for billing test doubles |

### 3. Set up the database

```bash
npx prisma migrate dev
npx prisma generate
```

### 4. Create the BigCommerce app

In the [BC Developer Portal](https://devtools.bigcommerce.com):

1. **My Apps → Create App**
2. Set **Auth Callback URL**: `https://your-domain.com/api/auth`
3. Set **Load Callback URL**: `https://your-domain.com/api/load`
4. Set **Uninstall Callback URL**: `https://your-domain.com/api/uninstall`
5. Set **Remove User Callback URL**: `https://your-domain.com/api/removeUser`

**Required OAuth scopes:**

| Scope | Required for |
|---|---|
| `store_v2_content` | Page duplication (all plans) |
| `store_v2_products_read_only` | Category / Product / Brand / Blog template types |

### 5. Local development

```bash
# Expose local server via ngrok (required for BC iframe auth)
ngrok http 3000

# Start the dev server
npm run dev
```

Set `AUTH_CALLBACK` in `.env.local` to your ngrok URL + `/api/auth`, and update the BC Dev Portal callbacks to match.

Install the app on your sandbox store via the Dev Portal → **Install** button.

---

## Deployment

### Railway (recommended)

```bash
railway login
railway init
railway add postgresql
railway up
```

Set all environment variables in the Railway dashboard. Railway auto-runs Prisma migrations on deploy if you add this to `package.json`:

```json
"scripts": {
  "postinstall": "prisma generate",
  "build": "prisma migrate deploy && next build"
}
```

### Vercel

1. Connect your GitHub repo to Vercel
2. Add all env vars in Project → Settings → Environment Variables
3. Add a `vercel.json` with the Prisma generate step if needed

The app must be deployed to a public HTTPS URL before installing on a real BigCommerce store.

---

## Billing Setup (BigCommerce Unified Billing)

1. In the Dev Portal, go to your app → **Billing**
2. Create two plans: **Starter** ($19/mo) and **Pro** ($49/mo)
3. Copy the plan IDs into `BC_PLAN_ID_STARTER` and `BC_PLAN_ID_PRO` env vars
4. Set the billing webhook URL to `https://your-domain.com/api/billing/webhook`
5. BC will send signed JWT webhooks on subscription create/update/cancel events

The app verifies webhook signatures using the same `CLIENT_SECRET` as the OAuth flow.

---

## Project Structure

```
app/
  api/
    auth/           OAuth install callback
    load/           BC load (every app open)
    bc/
      channels/     GET /api/bc/channels
      entities/     GET /api/bc/entities?type=page|category|product|brand|blog
      pages/        GET+POST /api/bc/pages
      page-snapshot/  GET /api/bc/page-snapshot
      widget-preview/ POST /api/bc/widget-preview
      duplicate/    POST /api/bc/duplicate  ← core duplication endpoint
    billing/
      webhook/      BC Unified Billing events
      status/       Current billing status + pricing
      upgrade/      Redirect to upgrade page
    plan/           GET /api/plan — plan info + usage
    history/        GET /api/history — duplication log (Starter+)
  components/
    page-duplicator/  All UI components
lib/
  services/
    bigcommerce-content.ts  BC Content + Catalog API calls
    duplication.ts          Core copy/merge logic
    plan-enforcer.ts        Plan limits + pricing
hooks/                SWR data-fetching hooks
types/                TypeScript types
prisma/               Schema + migrations
```

---

## Development Notes

- **Middleware** is in `proxy.ts` (Next.js 16 convention — not `middleware.ts`)
- **Session** via `getSession(request: NextRequest)` in `lib/auth.ts`
- Access tokens stored AES-256-GCM encrypted in the database
- Client components must not hold `accessToken` in state
- The app only renders inside a BigCommerce admin iframe; direct browser access redirects to `/launch-required`

---

## Next Steps (Go Live)

The codebase is feature-complete. These are the remaining operational steps to ship to real merchants.

### 1. BC Developer Portal — create the app record

1. Go to [devtools.bigcommerce.com](https://devtools.bigcommerce.com) → **My Apps → Create App**
2. Fill in all four callback URLs pointing at your deployed domain
3. Under **OAuth scopes**, request `store_v2_content` (required) and `store_v2_products_read_only` (required for category/product/brand/blog templates)
4. Save — you'll get a `CLIENT_ID` and `CLIENT_SECRET`; add both to your env vars

### 2. BC Unified Billing — set up plans

1. In the Dev Portal, go to your app → **Billing**
2. Create a **Starter** plan at $19/mo and a **Pro** plan at $49/mo
3. Optionally create a **Plus** plan at $79/mo if you want the multi-page tier enabled
4. For each paid plan, configure trial period and channel add-on options (50% of base rate per extra channel)
5. Copy the plan IDs into `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, and `BC_PLAN_ID_PLUS` as needed
6. Set `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, and `BC_ACCOUNT_API_TOKEN` for the Unified Billing Account GraphQL API
7. Set the billing webhook endpoint to `https://your-domain.com/api/billing/webhook`

### 3. Deploy to production

```bash
# Railway (recommended)
railway login && railway init && railway add postgresql && railway up

# Then set all env vars in the Railway dashboard
```

Prisma migrations run automatically during `npm run build` (`prisma migrate deploy`). Verify the deploy log shows `All migrations have been successfully applied`.

### 4. Sandbox smoke test

Install the app on a BigCommerce sandbox store via the Dev Portal → **Install** button, then verify:

- [ ] OAuth install completes and redirects to the app
- [ ] Source panel loads templates and pages
- [ ] Category / product / brand selectors work (requires `store_v2_products_read_only` scope)
- [ ] **Copy All** duplicates content to an existing page
- [ ] **Copy All** creates a new page correctly
- [ ] Merge strategy (overwrite vs merge) works as expected
- [ ] Free plan counter decrements after each duplication
- [ ] Upgrading to Starter/Pro via the Billing drawer updates the plan badge
- [ ] History drawer shows duplication log (Starter+)
- [ ] Pro plan: drag-and-drop widgets between regions, **Copy Selected** works
- [ ] Multi-channel: channel selector appears for stores with multiple channels; non-default channels require add-on
- [ ] Uninstall revokes store access without resetting the free-plan duplicate counter on reinstall

### 5. App Marketplace submission

1. In the Dev Portal → your app → **Listing**, fill in name, description, screenshots, and pricing
2. Submit for review — BC typically takes 1–2 weeks
3. While under review, keep the sandbox install active for BC's QA team
4. After approval, verify the live listing's billing setup still points to your deployed webhook endpoint
