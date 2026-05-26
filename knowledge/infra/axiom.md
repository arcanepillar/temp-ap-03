# Axiom — Log Drain Setup

Axiom receives logs from all Railway services via log drains and from Cloudflare via Logpush.
No Axiom SDK is installed in any app — logs flow from stdout through the drain.

---

## Railway Log Drains

One drain per service. Configure in Railway dashboard:
**Project → Service → Settings → Observability → Log Drains → Add Drain**

| Service | Railway service name | Axiom dataset |
|---|---|---|
| platform-api | `platform-api` | `arcane-platform-api` |
| duplicator | `duplicator` | `arcane-duplicator` |
| widgets | `widgets` | `arcane-widgets` |
| cms | `cms` | `arcane-cms` |

Drain type: **Axiom**
URL format: `https://api.axiom.co/v1/datasets/<dataset>/ingest`
Headers: `Authorization: Bearer <AXIOM_API_TOKEN>`

**Swap cost:** Change the drain URL in Railway dashboard. No code changes.

---

## Cloudflare Logpush (Website)

> **Note:** Verify your Cloudflare plan supports Logpush before configuring. Workers Logs
> Logpush requires a paid Cloudflare plan. If unavailable, rely on Cloudflare dashboard logs
> and Sentry for website errors.

If available:
**Cloudflare dashboard → Analytics & Logs → Logpush → Create job → Workers trace events**

- Destination: HTTP (Axiom)
- Endpoint: `https://api.axiom.co/v1/datasets/arcane-website/ingest`
- Headers: `Authorization: Bearer <AXIOM_API_TOKEN>`, `Content-Type: application/json`

Axiom dataset: `arcane-website`

---

## Axiom Dataset Naming

| Dataset | Source |
|---|---|
| `arcane-platform-api` | Platform API Railway logs |
| `arcane-duplicator` | Duplicator Railway logs |
| `arcane-widgets` | Widgets Railway logs |
| `arcane-cms` | CMS Railway logs |
| `arcane-website` | Cloudflare Workers Logpush |

---

## Axiom Alert Monitors

Configure these monitors after logs start flowing (Axiom → Monitors → Create):

| Alert | Query | Window | Threshold |
|---|---|---|---|
| 5xx spike | `level:"error" AND status:>=500` per service | 5 min | >2% error rate |
| Auth callback failures | `url:"/api/auth" AND status:>=400` | 5 min | any failure |
| Load callback failures | `url:"/api/load" AND status:>=400` | 5 min | any failure |
| Uninstall failures | `url:"/api/uninstall" AND status:>=400` | 5 min | any failure |
| Billing route failures | `url:"/api/billing/*" AND status:>=400` | 5 min | any failure |
| BC 401/403 spike | `status:401 OR status:403` | 10 min | elevated rate |
| Duplication failure rate | `eventType:"duplication.failed"` vs `"duplication.started"` | 15 min | >5% |
| Widget placement failures | `url:"/api/placements" AND status:500` | 5 min | any |
| Platform API service-auth | `url:"/internal/*" AND status:401` | 5 min | any |
| DB readiness failure | `url:"/api/ready" AND status:503` | immediate | any |

Sentry notification: wire alerts to Sentry or PagerDuty as needed.
