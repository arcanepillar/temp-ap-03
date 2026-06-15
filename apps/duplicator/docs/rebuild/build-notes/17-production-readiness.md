# 17. Production Readiness

## Goal

Prepare the app for production launch: runbooks, backups, restore drills, key rotation, provider
cutover docs, browser QA, support operations, legal/privacy evidence, security questionnaire,
Marketplace reviewer package, release gates, and rollback procedures.

## Why This Exists

An app can compile and still be unlaunchable. Production readiness ensures support, recovery,
security, and deploy processes are understood before merchants depend on the app.

## Learn Before Coding

- Difference between deployment and launch.
- Backup versus restore drill.
- Key rotation and encrypted tokens.
- Provider cutover from Railway to Neon.
- Incident runbooks.
- Marketplace submission evidence and blocker review.
- SLO and alert thresholds for launch-critical systems.
- Day-one readiness evidence across support, legal, security, release, Marketplace, DR, and
  enterprise hooks.

## Required Runbooks

```txt
broken install/load
no-cookie launch failure
billing webhook failure
stuck pending checkout
PlatformSync dead letters
failed jobs
notification outage
BigCommerce rate-limit spike
DB unavailable
R2 unavailable
token decryption failure
Railway-to-Neon cutover
Marketplace submission rejection
support escalation failure
privacy/data deletion request
security questionnaire request
```

## Release Gates

- target architecture contract reviewed against implementation
- `docs/standards.evidence.json` complete and validated
- `docs/readiness/` evidence complete and linked from standards evidence
- Marketplace submission runbook complete
- Marketplace reviewer package complete
- legal/privacy compliance doc complete
- support operations doc complete
- security questionnaire evidence complete
- release management doc complete
- disaster recovery doc complete with restore drill evidence
- enterprise-readiness posture documented
- no-cookie browser smoke passes
- OAuth state replay tests pass
- billing checkout/return/webhook passes
- webhook registration/delivery/replay tests pass when webhooks are declared
- admin auth works
- repair actions audit correctly
- tenant isolation tests pass
- Sentry scrubber verified
- no secrets in logs
- PlatformSync replay works
- job flows pass
- accessibility and narrow-iframe checks pass
- migration status clean
- build/migrate separation verified
- rollback docs complete
- backup restore drill complete

## Initial SLO And Alert Gates

Define exact thresholds in the monitoring backend before launch. Initial minimum gates:

- `/api/ready` failure alerts after sustained failures.
- route 5xx rate alert for protected API routes.
- no-cookie launch failure rate alert.
- billing webhook processing delay alert.
- pending checkout stale-age alert.
- PlatformSync dead-letter count alert.
- webhook dead-letter count alert.
- job queue age and failed-job rate alerts.
- BigCommerce rate-limit spike alert.
- notification failure spike alert if external notifications are enabled.

## Acceptance Criteria

- Launch checklist is complete.
- Restore drill has been run.
- Secrets rotation plan exists.
- Railway-to-Neon migration path is documented.
- Cloudflare Worker rollback path is documented.
- BigCommerce Developer Portal callbacks use production Worker domain.
- Standards evidence, generated docs, runbooks, and Marketplace submission materials are ready for
  review before the Marketplace listing is submitted.
- Day-one readiness evidence is complete for launch-blocking categories and Marketplace-blocking
  categories before submission.
- Support, legal/privacy, release, DR, security questionnaire, and reviewer package owners are
  assigned.

## Verification

```bash
pnpm build
pnpm test
pnpm validate:app duplicator
pnpm --filter duplicator test:e2e
```

## Codex Review Questions

- What is the fastest rollback path?
- What data could be lost in a DB restore?
- What happens to R2 artifacts after DB point-in-time restore?
- Which incidents can support repair without engineering access?
