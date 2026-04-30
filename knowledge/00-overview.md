# Workspace Overview

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`

## Purpose

This workspace groups multiple independently deployable BigCommerce apps under one parent folder.
The apps may differ by product domain, but they should share the same platform rules for auth,
embedding, security, billing, route structure, persistence patterns, and operational safety.

## What Belongs Here

### Shared knowledge

Put these in `knowledge/`:

- embedded app lifecycle
- auth/session rules
- embed security and cookie rules
- billing and webhook patterns
- env and secret handling
- Next.js / Prisma conventions
- testing defaults
- new-app bootstrap instructions

### App-local docs

Keep these inside each app:

- feature inventory
- product workflows
- app-specific deep dives
- app-specific tradeoffs
- app backlog and known gaps

### Code

Keep code inside app folders unless it has stabilized enough to extract into `packages/`.

## How AI Agents Should Use This Folder

1. Read the root workspace docs first.
2. Read the relevant shared domain docs next.
3. Then read the target app's local docs and code.
4. Prefer documented defaults before proposing new architecture.
5. If introducing a reusable pattern, update `knowledge/` first or alongside the code.

## Current Defaults

- BigCommerce embedded apps
- Next.js App Router as primary default
- TypeScript
- Prisma + PostgreSQL
- Tailwind
- Server-owned BigCommerce API access
- Hosted billing flows through BigCommerce Unified Billing when paid plans exist
