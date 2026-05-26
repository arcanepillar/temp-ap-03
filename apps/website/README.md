# Arcane & Pillar Website

Next.js 16 App Router marketing and documentation site for Arcane & Pillar BigCommerce apps.
Content is fetched from the Payload CMS through `@arcane/content-client`; the website does not
own a database and does not call BigCommerce APIs.

## Commands

```bash
pnpm dev
pnpm build
pnpm lint
pnpm typecheck
pnpm preview
pnpm deploy
```

## Environment

```txt
NEXT_PUBLIC_CMS_URL=https://your-cms.example.com
NEXT_PUBLIC_SITE_URL=https://arcanepillar.com
```

`NEXT_PUBLIC_SITE_URL` defaults to `https://arcanepillar.com` when omitted.

## Deployment

The production target is Cloudflare Workers through `@opennextjs/cloudflare`. Static assets are
served from Workers assets, and ISR/data cache output uses the `NEXT_INC_CACHE_R2_BUCKET` binding.
