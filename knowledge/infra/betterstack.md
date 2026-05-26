# BetterStack — Uptime Monitoring & Status Page

BetterStack polls health endpoints we own. Swapping the tool means changing URLs in the
BetterStack dashboard — no code changes required.

---

## Uptime Monitors

Register these URLs in BetterStack Uptime:
**BetterStack dashboard → Uptime → New monitor → HTTP(S)**

| Service | URL | Check interval | Expected status |
|---|---|---|---|
| Platform API | `https://platform-api.railway.app/healthz` | 1 min | 200 |
| Duplicator | `https://duplicator.railway.app/api/health` | 1 min | 200 |
| Widgets | `https://widgets.railway.app/api/health` | 1 min | 200 |
| CMS | `https://cms.railway.app/api/health` | 1 min | 200 |
| Website | `https://arcanepillar.com/` | 5 min | 200 |

> Replace `railway.app` hostnames with actual Railway service URLs from the Railway dashboard.

### Health vs Ready

| Endpoint | Purpose | Check |
|---|---|---|
| `/api/health` | Process is alive (BetterStack polls this) | Always 200, no DB |
| `/api/ready` | DB is reachable (Railway health check, not BetterStack) | 200 OK or 503 |

BetterStack polls `/api/health` — lightweight, always 200.
Railway uses `/api/ready` for its deployment health gate — pings DB via Prisma `SELECT 1`.

---

## Status Page

**BetterStack dashboard → Status Pages → New status page**

- Name: Arcane & Pillar
- Domain: `status.arcanepillar.com` (set up CNAME to BetterStack)
- Add all monitors above as components

Link the status page from the website footer. The footer link lives in:
`apps/website/app/layout.tsx` — add to `footerSections` under a "Status" or "Company" section.

Example:
```tsx
{
  title: 'Company',
  links: [
    { href: 'https://status.arcanepillar.com', label: 'System Status' },
  ],
}
```

---

## Escalation

- BetterStack sends email/Slack alerts on monitor failure
- Wire BetterStack → Slack or PagerDuty for on-call pages
- Combine with Axiom alert monitors for full coverage (BetterStack = external uptime,
  Axiom = internal error rates)

---

## Swap Cost

Change the health check URLs in BetterStack to point at any other uptime monitoring tool.
The `/api/health` and `/api/ready` endpoints are owned by us and require no changes.
