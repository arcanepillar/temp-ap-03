# BigCommerce Workspace Rules

This workspace contains multiple BigCommerce apps plus shared knowledge in `knowledge/`.

## Required Reading Order

Before changing any app in this workspace:

1. Read `knowledge/00-overview.md`
2. Read `knowledge/01-working-rules.md`
3. Read `knowledge/02-architecture.md`
4. Read the relevant domain docs under `knowledge/bigcommerce/**` and `knowledge/platform/**`
5. Then read the target app's local `AGENTS.md`, product docs, and code

## Rules

- Shared knowledge in `knowledge/` is the default source of truth for platform patterns.
- App-local docs may add stricter rules, but they must not silently contradict shared platform rules.
- Reuse documented patterns before inventing new ones.
- If a reusable pattern changes, update `knowledge/` in the same task.
- Keep reusable reasoning in `knowledge/`; keep reusable code in `packages/` if and when shared code is extracted.
- Keep app-specific behavior, product workflows, and implementation details inside each app folder.
- For new apps, start with `knowledge/bootstrap/new-bigcommerce-app.md`.

## Default Technical Assumptions

- BigCommerce embedded apps
- Next.js App Router or Remix
- TypeScript
- Prisma + PostgreSQL
- Tailwind
- Billing, logging, auth, uninstall, and webhook handling are first-class concerns

## Documentation Policy

- Code is still the final source of truth.
- `knowledge/` captures durable cross-app patterns.
- App-local deep-dive docs explain one app's implementation and should not be treated as universal defaults.
