# Marketplace Submission Runbook

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-06-14`
- Canonical sources: `bigcommerce-standards-checklist.md`, `day-one-readiness.md`, `production-readiness-and-rollout.md`, `billing-plans-gating.md`, `auth-cookieless.md`

## Purpose

This runbook defines the final checks before submitting an app to the BigCommerce Marketplace.
Production launch and Marketplace submission are related but not identical: Marketplace review also
needs evidence, screenshots, callback URLs, billing behavior, and support-ready documentation.

## Required Evidence

Before submission, gather:

- completed `docs/bigcommerce-standards-checklist.md`
- completed `docs/standards.evidence.json`
- completed `docs/readiness/marketplace-reviewer-package.md`
- completed `docs/readiness/legal-privacy-compliance.md`
- completed `docs/readiness/support-operations.md`
- completed `docs/readiness/security-questionnaire.md`
- completed `docs/readiness/release-management.md`
- `pnpm validate:app <name>` output
- no-cookie browser smoke test output
- BigCommerce sandbox install/load/uninstall test output
- billing checkout/return/webhook test output for paid apps
- production callback URLs
- app scopes
- screenshots for Marketplace listing and review
- privacy/data classification summary
- support contact and escalation path
- rollback procedure
- incident runbooks
- reviewer test account and demo store data
- reviewer walkthrough with request ID guidance
- known limitations and not-applicable feature notes
- app icon, screenshots, hero/feature graphics, and demo video if used
- public Terms of Service, Privacy Policy, support URL, docs URL, and security contact

## Submission Checklist

1. Confirm BigCommerce Developer Portal app settings:
   - auth callback
   - load callback
   - uninstall callback
   - scopes
   - Marketplace listing URL/assets
2. Confirm production environment:
   - Worker deployed
   - custom domain configured
   - Hyperdrive bound
   - R2 bucket bound
   - secrets configured
   - `/api/health` and `/api/ready` pass
3. Confirm app flows:
   - install
   - load
   - direct-open relaunch state
   - no-cookie API calls
   - billing checkout and return
   - uninstall
   - reinstall
4. Confirm support flows:
   - request ID visible on failures
   - admin diagnostics protected
   - billing repair path documented
   - outbox/dead-letter repair path documented
5. Confirm UI review:
   - iframe layout
   - responsive widths
   - keyboard navigation
   - focus management
   - contrast
   - text scaling
6. Confirm listing and reviewer package:
   - app name, category, tagline, short description, long description, keywords, and feature claims
   - plan names, prices, trial details, and billing catalog match BigCommerce setup
   - screenshots and demo video match the current production UI
   - reviewer account and demo store work
   - reviewer walkthrough covers install, load, core action, billing, uninstall, reinstall, and
     one locked/unsupported state
   - support, docs, privacy, terms, and security contact links are live
7. Confirm legal and operations:
   - data inventory and data classification are complete
   - retention, deletion, export, and privacy request processes are documented
   - release notes, rollback, incident response, and status communication processes are ready
   - security questionnaire evidence is complete

## Submission Blockers

- Any protected API works only with cookies.
- BigCommerce access token appears in client, logs, or generated docs.
- Required standards evidence is missing.
- Day-one readiness evidence is missing.
- Billing status can drift without a repair path.
- Uninstall leaves active jobs or usable tokens.
- Tenant isolation tests are missing.
- Admin repair routes are unprotected.
- Rollback is undocumented.
- Marketplace listing claims do not match implemented behavior.
- Pricing, plan names, screenshots, or docs do not match the app and billing catalog.
- Reviewer package is missing demo data, walkthrough, support contact, legal links, or known
  limitation notes.
- Support, legal/privacy, release, security questionnaire, or DR docs are missing.

## Post-Submission

After submission:

- keep production smoke checks running
- monitor install/load failures
- monitor billing checkout and webhook failures
- keep a rollback window open after any review-requested change
- record review feedback in app docs, not transient notes
