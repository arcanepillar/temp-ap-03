# Request Flows

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `src/server/*-routes.ts`, `lib/auth.ts`, `lib/services/**`, `lib/db.ts`

## Install Auth Flow

Files:
- `src/server/native-api-routes.ts`
- `lib/auth.ts`
- `lib/db.ts`
- `lib/security.ts`

Steps:

1. BigCommerce hits `GET /api/auth` with install callback query params.
2. `getBCAuth()` exchanges that query for a BC session payload.
3. `encodePayload()` creates the app JWT cookie payload containing only store/user context.
4. `setSession()` upserts:
   - `User`
   - `Store`
   - `StoreUser`
5. The route redirects to `/` on the app origin and preserves `context=store/<hash>`.
6. `setSessionCookie()` writes `bc_app_session`.

Why it is structured this way:

- install is the only moment BC gives a fresh access token directly
- cookie signing is separated from token storage so the browser never holds the BC token
- the DB upsert path is idempotent because BC may resend callbacks

## App Load Flow

Files:
- `src/server/native-api-routes.ts`
- `lib/auth.ts`
- `lib/db.ts`

Steps:

1. BC loads the embedded app through `GET /api/load` with `signed_payload_jwt`.
2. `getBCVerify()` validates the signed payload.
3. `setSession()` refreshes local store/user membership state.
4. `getOrCreatePlan()` materializes a free-plan row if needed.
5. The route redirects back to the app path from `session.url`, preserving `context`.
6. A fresh app cookie is set.

Important detail:

`/api/load` is both a bootstrap path and a soft repair path. It can recreate missing local plan
state without a separate migration-like setup request.

## Authenticated API Flow

Files:
- `lib/auth.ts`
- `lib/security.ts`
- any protected `src/server/*-routes.ts` route

Steps:

1. Route calls `getSession(request)`.
2. Cookie `bc_app_session` is decoded and JWT-verified.
3. `StoreUser` membership is checked in Postgres.
4. BC access token is loaded and decrypted from `Store`.
5. Route continues with store-scoped token + store hash + user identity.

Why both cookie and DB check exist:

- the cookie proves the app issued the session
- the DB check proves the user is still allowed to act in that store

## Duplicate Request Flow

Files:
- `src/server/duplicator-workflow-routes.ts`
- `lib/services/bigcommerce-content.ts`
- `lib/services/duplication.ts`
- `lib/db.ts`

Steps:

1. Authenticate via `getSession()`.
2. Parse `DuplicateRequest`.
3. Load `Plan` and enforce:
   - free duplication limit
   - selective-copy tier gate
   - channel lock / allowlist rules
4. Create destination page first if `newPageData` is present.
5. Fetch source snapshot from BC.
6. Remove `--global` regions.
7. Build destination payload from one of:
   - full copy source regions
   - `finalRegions`
   - legacy `selectedWidgets`
8. If merge mode applies and `finalRegions` is not present:
   - fetch destination snapshot
   - run `mergeRegions()` or `smartMergeRegions()`
9. If destination already exists:
   - fetch destination snapshot again
   - best-effort write a `RestorePoint`
10. Publish final regions to BC.
11. If `copySeo` applies, best-effort patch SEO fields.
12. Log success.
13. Update plan state:
   - free: lock first-used channel and increment count
   - paid one-channel no-allowlist case: seed explicit allowlist
14. Return `{ success: true, destEntityId }`.

Failure path:

- duplication failure is logged best-effort to `DuplicationLog`
- telemetry must not mask the original API error

## Restore Flow

Files:
- `src/server/duplicator-workflow-routes.ts`
- `lib/db.ts`
- `lib/services/bigcommerce-content.ts`

List flow:

1. Authenticate.
2. Verify plan is Starter+.
3. Read restore points by `storeHash` + `channelId`.
4. Exclude heavy `regionsJson` from the list response.

Apply flow:

1. Authenticate.
2. Verify plan is Starter+.
3. Load restore point by id.
4. Verify `point.storeHash === session.storeHash`.
5. Parse and normalize `regionsJson`.
6. Publish regions back to the original page.
7. Log restore as a duplication event.

## Export / Import Flow

### Export

Files:
- `src/server/duplicator-workflow-routes.ts`
- `lib/services/bigcommerce-content.ts`
- `lib/services/duplication.ts`

Steps:

1. Authenticate and verify Pro+.
2. Fetch page snapshot.
3. Remove global regions.
4. Return self-describing JSON with metadata and `Content-Disposition`.

### Import

Files:
- `src/server/duplicator-workflow-routes.ts`

Steps:

1. Authenticate and verify Pro+.
2. Parse upload payload.
3. Normalize regions server-side.
4. Publish to BC.
5. Log success or failure.

## Billing Change Flow

Files:
- `src/server/billing-routes.ts`
- `packages/billing-routes/src/index.ts`
- `lib/services/billing/*.ts`
- `lib/db.ts`

Immediate purchase / upgrade / add-channel flow:

1. Authenticate.
2. Load `Plan`, pending `BillingChange`, and billing identity.
3. Classify requested change with `classifyBillingChange()`.
4. Quote requested tier/channel combination.
5. Create a `BillingChange` row.
6. Create hosted checkout through Unified Billing GraphQL.
7. Save checkout id + url into the same row.
8. Browser leaves the app for hosted checkout.

Return flow:

1. BC redirects to `GET /api/billing/return?nonce=...`.
2. App looks up the `BillingChange` by nonce.
3. App lists live subscriptions from Unified Billing.
4. If an active subscription is found:
   - sync `Plan`
   - promote pending target channel ids if the checkout matches
   - mark `BillingChange` completed
5. Redirect back into the embedded app with `?billing=success` or `?billing=abandoned`.

Webhook flow:

1. BC posts `signed_payload_jwt`.
2. App verifies signed payload.
3. Payload is normalized into internal billing fields.
4. `syncPlanFromWebhookPayload()` updates `Plan`.
5. Matching pending checkout is completed if the webhook confirms it.

Scheduled downgrade / remove-channel flow:

1. Authenticate.
2. Verify request is a lower-cost change.
3. Read active subscription from BC.
4. Store pending change with `status = pending_effective_date`.
5. When due, `apply-scheduled-change` starts the lower-price checkout.

## What To Debug First

| Symptom | Check first |
| --- | --- |
| Embedded app opens to launch-required | the Hono HTML gate, embed headers, cookie expiry |
| API says unauthorized | `getSession()`, `StoreUser`, cookie integrity |
| Copy succeeded but SEO did not move | best-effort `copySeo` path in duplicate route |
| Billing shows stale plan | `/api/billing/status`, webhook delivery, `syncPlanFromWebhookPayload()` |
| Restore list is empty | restore-point size cap, existing-page only behavior, Starter+ gate |
