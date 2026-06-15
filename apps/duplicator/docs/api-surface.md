# Page Duplicator API Surface

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`
- Canonical sources: `src/server/native-api-routes.ts`, `src/server/bigcommerce-content-routes.ts`, `src/server/duplicator-workflow-routes.ts`, `src/server/billing-routes.ts`, `src/server/internal-routes.ts`

## Auth And Session

- `GET /api/auth`: BigCommerce install authorization callback
- `GET /api/load`: signed app load and session refresh
- `POST /api/logout`: remove the current user-store access relationship
- `GET /api/uninstall`: revoke store access and memberships on uninstall while retaining durable plan/billing history
- `GET /api/removeUser`: remove a user when BigCommerce requests it

## BigCommerce Content

- `GET /api/bc/channels`: list available storefront channels
- `PATCH /api/bc/channels/activate`: persist the merchant's explicit paid-plan channel allowlist
- `GET /api/bc/entities`: list entities for the selected template
- `GET /api/bc/regions`: list region names for a template file
- `GET /api/bc/page-snapshot`: fetch a page content snapshot
- `GET /api/bc/pages`: list pages for selection
- `POST /api/bc/pages`: create a new destination page
- `POST /api/bc/duplicate`: execute the duplication workflow

## Plan, History, Restore, And Layouts

- `GET /api/plan`: current tier, limits, remaining usage, and channel count
- `GET /api/history`: duplication history for the store
- `GET /api/restore`: list restore points for a channel
- `POST /api/restore/[id]/apply`: publish a stored restore point back to its original page
- `GET /api/layouts/export`: download a page layout as JSON
- `POST /api/layouts/import`: publish uploaded layout JSON to a destination page

## Billing

- `GET /api/billing/status`: billing state for the current plan
- `POST /api/billing/checkout`: create an immediate checkout for purchase, upgrade, or added channels
- `POST /api/billing/clear-pending-checkout`: abandon a stalled hosted checkout
- `POST /api/billing/schedule-change`: schedule a downgrade or reduced channel count for period end
- `POST /api/billing/apply-scheduled-change`: start the saved lower-price checkout once a scheduled change becomes due
- `POST /api/billing/cancel`: cancel the current subscription
- `POST /api/billing/cancel-scheduled-change`: abandon a scheduled downgrade or channel reduction
- `GET /api/billing/return`: reconcile the returned checkout into the store plan
- `GET /api/billing/upgrade`: compatibility redirect that preserves older upgrade links and routes back into the billing page
- `POST /api/billing/webhook`: signed billing updates from BigCommerce
