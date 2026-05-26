# Widget Creator

- Scope: `app-summary`
- Status: `scaffolded`
- Last reviewed: `2026-05-16`

## Purpose

BigCommerce embedded app where merchants create and manage their own custom widget templates.
BigCommerce owns the current published widget body; the app stores local ownership metadata,
BigCommerce UUIDs, billing/channel state, and plan-retained version snapshots for history and
rollback.

## Runtime

- App path: `apps/widget-creator`
- Package: `@arcane/widget-creator`
- Runtime: Hono server + Vite React SPA
- Hosting target: Railway
- Database: app-specific PostgreSQL with Prisma

## Pricing Defaults

| Tier | Published widgets | Version history | Import/export |
| --- | ---: | --- | --- |
| Free | 1 | none | no |
| Starter | 5 | last 3 versions | no |
| Pro | 25 | last 25 versions | yes |
| Plus | 100 | last 100 versions | yes |

Paid tiers use the standard Arcane & Pillar channel model: first channel at full plan price,
additional activated channels at 50% of the base plan price.

## Key Rules

- Current widget HTML/CSS/JS/schema is fetched from BigCommerce by UUID for editing.
- Local version snapshots are plan-retained history, not the source of truth for current content.
- Rollback should publish an old snapshot back to BigCommerce as a new current version.
- Pro/Plus import and export use a versioned Widget Creator JSON file; import creates a new
  BigCommerce widget template and local metadata row rather than overwriting an existing widget.
- Access tokens stay server-side.
