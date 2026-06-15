# Standards Evidence Schema

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-06-14`
- Canonical sources: `bigcommerce-standards-checklist.md`, `day-one-readiness.md`, `plug-and-play-app-platform.md`, `build-notes/16-tests-validation.md`

## Purpose

The BigCommerce standards checklist and day-one readiness checklist are human-readable. This schema
defines the machine-readable evidence file that generated apps should use so
`pnpm validate:app <name>` can enforce standards completion, launch readiness, Marketplace
readiness, and explicitly documented not-applicable decisions.

Generated apps should create:

```txt
apps/<name>/docs/standards.evidence.json
```

## Schema

```json
{
  "$schema": "./standards.evidence.schema.json",
  "app": "duplicator",
  "lastReviewed": "2026-06-14",
  "items": {
    "architecture.multiTenant.rowsScoped": {
      "status": "passed",
      "level": "launch_blocking",
      "category": "architecture",
      "sourceChecklist": "bigcommerce-standards-checklist.md#multi-tenant-architecture",
      "applicability": "required",
      "owner": "engineering",
      "reviewCadence": "before_release",
      "lastVerified": "2026-06-14",
      "evidence": [
        "apps/duplicator/src/db/schema.ts",
        "apps/duplicator/lib/repositories/",
        "apps/duplicator/__tests__/tenant-isolation.test.ts"
      ],
      "notes": "All tenant-owned repositories require TenantScope."
    },
    "marketplace.reviewerPackage": {
      "status": "blocked",
      "level": "marketplace_blocking",
      "category": "marketplace",
      "sourceChecklist": "day-one-readiness.md#13-marketplace-and-reviewer-package",
      "applicability": "required",
      "owner": "product",
      "reviewCadence": "before_marketplace_submission",
      "lastVerified": null,
      "evidence": [],
      "notes": "Blocked until demo store, walkthrough, screenshots, and billing review notes exist."
    },
    "webhooks.registration": {
      "status": "not_applicable",
      "level": "launch_blocking",
      "category": "webhooks",
      "sourceChecklist": "bigcommerce-standards-checklist.md#registration",
      "applicability": "conditional",
      "owner": "engineering",
      "reviewCadence": "before_release",
      "lastVerified": "2026-06-14",
      "reason": "This app only uses Unified Billing webhooks in launch scope."
    }
  }
}
```

## Item Fields

| Field | Required | Meaning |
| --- | --- | --- |
| `status` | yes | `passed`, `not_applicable`, or `blocked`. |
| `level` | yes | `launch_blocking`, `marketplace_blocking`, `enterprise_blocking`, `operational`, or `future`. |
| `category` | yes | Readiness area such as `architecture`, `auth`, `billing`, `security`, `support`, `legal`, `marketplace`, or `release`. |
| `sourceChecklist` | yes | Checklist file and heading that created the requirement. |
| `applicability` | yes | `required`, `conditional`, or `not_applicable_candidate`. |
| `owner` | yes | Responsible role or team. |
| `reviewCadence` | yes | When the item must be reviewed, such as `before_release`, `before_marketplace_submission`, `quarterly`, or `annually`. |
| `lastVerified` | required for `passed` | Date the evidence was last verified. |
| `evidence` | required for `passed` | Files, tests, generated docs, runbooks, or config proving the item. |
| `reason` | required for `not_applicable` | Why the item does not apply to this app. |
| `notes` | no | Short implementation note. |

## Required Categories

Generated evidence files must include these categories, even when an app marks individual items as
not applicable:

- `architecture`
- `tenantIsolation`
- `authSessionEmbed`
- `apiBigCommerce`
- `billing`
- `webhooks`
- `jobs`
- `security`
- `observability`
- `adminSupport`
- `qaAccessibilityPerformance`
- `backupDisasterRecovery`
- `releaseManagement`
- `legalPrivacyCompliance`
- `marketplaceReviewerPackage`
- `enterpriseReadiness`
- `appSpecific`

## Validation Rules

`pnpm validate:app <name>` should fail when:

- a required item is missing
- a launch-blocking or Marketplace-blocking item is `blocked`
- a `passed` item has no evidence
- a `passed` item has no `lastVerified`
- a `not_applicable` item has no reason
- an item has no category, source checklist, applicability, owner, or review cadence
- evidence paths do not exist
- stale evidence points to old runtime, ORM, auth, or route conventions
- required categories are missing from the evidence file
- Marketplace submission is attempted while a `marketplace_blocking` item is blocked
- production launch is attempted while a `launch_blocking` item is blocked

## Maintenance

When `bigcommerce-standards-checklist.md` or `day-one-readiness.md` changes, update the generated
schema and evidence file template in the same task.
