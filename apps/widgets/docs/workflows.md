# Widget Templates App — Workflows

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-05-04`
- Canonical sources: `lib/services/channel-templates.ts`, `lib/services/placements.ts`, `lib/services/merchant-templates.ts`, `src/client/features/**`

## Template Enable Workflow

1. Merchant selects a channel in the app shell channel selector.
2. Merchant opens the template browser (`/widgets`) and finds a template to enable.
3. Client calls `POST /api/channels/[channelId]/templates/[id]/enable`.
4. Server validates session, plan, and channel access (`assertPlanCoversChannel`).
5. If no `StoreWidgetTemplate` row exists for this store + template, `buildBcTemplatePayload`
   assembles the BC widget template from HTML/CSS/JS/query/schema and provisions it to BC.
6. If a row already exists (another channel previously enabled the template), the existing
   `bcTemplateUuid` is reused — BC templates are store-scoped, not channel-scoped.
7. A `ChannelTemplate` row is upserted with `enabled: true`.

## Template Disable Workflow

1. Merchant calls `POST /api/channels/[channelId]/templates/[id]/disable`.
2. Server validates session and checks if this is the last enabled channel for the template.
3. If other channels remain enabled: only the `ChannelTemplate` row is set to `enabled: false`.
4. If this is the last enabled channel: the BC widget template is deprovisioned; the local
   `StoreWidgetTemplate` UUID is cleared on success or on BC 404 (stale UUID cleanup).
   Other BC delete failures keep local state enabled so the merchant can retry.

## Placement Creation Workflow

1. Merchant opens `/placements/new`.
2. Merchant selects page template, entity (if required), region, and label.
3. Merchant selects either an admin template config (`?configId=N`) or a merchant template
   (`?merchantTemplateId=N`) via the source query param.
4. Client calls `POST /api/placements`.
5. Server validates session, plan, and channel access.
6. Server provisions a BC placement via the Widgets API and stores the returned `bcPlacementUuid`.
7. The new `WidgetPlacement` row is returned and the placement list revalidates.

## Placement Reorder Workflow

1. Merchant drags a placement card in the active view.
2. Optimistic UI updates local sort order immediately via `arrayMove`.
3. Client calls `PATCH /api/placements/reorder` with the ordered id list.
4. Server runs a single Prisma transaction setting `sortOrder` 0, 1, 2… for the provided ids.
5. On API failure, the placement list revalidates from server state, rolling back the optimistic
   update.

## Placement Copy Workflow

1. Merchant opens the copy-to-channel dialog on a placement card.
2. Merchant selects the destination channel.
3. Client calls `POST /api/placements/[id]/copy`.
4. Server validates that the plan covers the destination channel.
5. Server provisions a new BC placement in the destination channel — placement UUIDs are not
   shared between channels.
6. A new `WidgetPlacement` row is created for the destination channel.

## Merchant Template Authoring Workflow (Plus+)

1. Plus merchant opens `/widgets/new-template`.
2. Merchant authors HTML, CSS, JS, an optional Storefront API Query, and a schema using the
   shared template code panel and Schema Builder.
3. Merchant uses variable chips and snippets to reference schema fields in Handlebars.
4. Local draft recovery preserves unsaved changes across sessions.
5. Client calls `POST /api/merchant/templates`.
6. Server enforces `canPerformAction(tier, 'merchantTemplates')` — 403 for non-Plus stores.
7. Server assembles the BC template payload and provisions it to BC; only the `bcTemplateUuid`
   and display metadata are written to the app DB.

## Merchant Template Edit Workflow (Plus+)

1. Merchant opens the edit page for their custom template.
2. Client calls `GET /api/merchant/templates/[id]` which fetches the current template content
   from BC (HTML/CSS/JS/query/schema are never stored in the app DB).
3. Merchant makes changes in the shared code panel and Schema Builder.
4. Client calls `PUT /api/merchant/templates/[id]`.
5. Server updates the template in BC using `create_new_version: true`, so existing placed widgets
   keep their saved BC template version.

## Template Update Workflow (Admin → Merchant Stores)

1. Admin edits BC-facing fields (name, HTML/CSS/JS, query, schema) in the admin panel.
2. `WidgetTemplate.version` increments by `0.01` on save.
3. On the admin template list, stores where `StoreWidgetTemplate.version < WidgetTemplate.version`
   show an Update action.
4. Admin triggers a push (individual or bulk) which calls the update API.
5. Server re-assembles `buildBcTemplatePayload` and pushes to BC; on success,
   `StoreWidgetTemplate.version` is updated and `lastUpdateError` is cleared.

## Billing Upgrade Workflow

1. Merchant opens `/billing`.
2. Merchant selects the target plan or add-on.
3. Client calls `POST /api/billing/checkout`.
4. Server creates a `BillingChange` record and starts a BC Unified Billing hosted checkout session.
5. BC redirects the merchant back to `/api/billing/return` after payment.
6. Server reconciles the `BillingChange` and updates the `Plan` row (tier, billing status, dates).
7. Billing webhooks from BC (`/api/billing/webhook`) keep plan state in sync for lifecycle events
   (subscription activated, cancelled, payment failed, etc.).
