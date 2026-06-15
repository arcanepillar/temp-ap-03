# 24. Billing UI And Entitlements

## Goal

Build the merchant billing page, plan gates, channel selection, quota state, pending checkout UX,
scheduled changes, and upgrade prompts.

## Why This Exists

Billing is not just checkout. It controls which features are available, which channels are covered,
how free quota is enforced, and how merchants recover from pending or failed billing changes.

## Plan Matrix

```txt
Free:
  duplicate quota: 5 total
  channel access: first-use locked channel

Starter:
  unlimited duplicate
  history
  restore
  paid selected channels

Pro:
  Starter features
  editor
  rearrange
  layouts
  selective widgets

Plus:
  Pro features
  multi-page copy
```

## Billing Page Data

From `GET /api/billing/status`:

```txt
current tier
billing status
billing interval
current channel count
selected/covered channel IDs
eligible channels
pending checkout
scheduled change
pricing snapshot
timeline events
available actions
```

## UI Actions

```txt
POST /api/billing/checkout
POST /api/billing/schedule-change
POST /api/billing/apply-scheduled-change
POST /api/billing/cancel-scheduled-change
POST /api/billing/cancel
POST /api/billing/free-channel
POST /api/billing/clear-pending-checkout
```

## Required UX

- Current plan card.
- Feature matrix.
- Channel selector for paid plans.
- Free channel lock explanation.
- Free quota remaining.
- Pending checkout age.
- Continue checkout CTA.
- Clear pending checkout CTA.
- Scheduled downgrade/channel reduction details.
- Cancel scheduled change CTA.
- Billing timeline.
- Upgrade prompts from feature gates.

## Entitlement Engine

Decision helpers:

```txt
canUseFeature(featureKey)
canAccessChannel(channelId)
canDuplicate()
canUseBillingAction(action)
getUpgradePrompt(decision)
```

Decision result:

```txt
allowed
reason
requiredPlan
currentPlan
channelId
billingStatus
quota
upgradeAction
supportMessage
```

## Server Rules

- Fail closed for unknown plan/product level.
- Billing status blocks risky writes when needed.
- Pending checkout blocks conflicting billing changes.
- Channel additions require checkout.
- Channel reductions are scheduled.
- Free channel lock is set on first successful free duplication.
- UI price estimates are advisory; server quote is authoritative.

## Acceptance Criteria

- Feature nav, cards, and route guards use same registry/gate definitions.
- Server rejects locked feature actions even if UI is bypassed.
- Pending checkout state is visible and recoverable.
- Billing timeline includes checkout, return, webhook, scheduled change, cancellation, and repair
  events.
- Entitlement tests cover every plan/feature/channel combination.

## Verification

```bash
pnpm --filter duplicator test -- billing
pnpm --filter duplicator test -- billing-price
pnpm --filter duplicator test -- plan-enforcer
pnpm --filter duplicator test -- channel-access
pnpm --filter duplicator test:e2e -- billing
```

## Codex Review Questions

- Which billing states block product writes?
- Why are channel reductions scheduled instead of immediate?
- What does pending checkout prevent?
- How does a locked feature decide which upgrade prompt to show?

