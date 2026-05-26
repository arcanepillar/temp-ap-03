#!/usr/bin/env tsx
/**
 * Backfills existing widgets store installs and billing records into Platform API.
 *
 * Run from the widget-creator app root:
 *   tsx --env-file=.env scripts/backfill-platform.ts [--dry-run]
 */
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../lib/generated/prisma/client.js'
import { createPlatformClient } from '@arcane/platform-client'

const isDryRun = process.argv.includes('--dry-run')

const databaseUrl = process.env.DATABASE_URL
const platformUrl = process.env.PLATFORM_API_URL
const platformToken = process.env.PLATFORM_API_TOKEN

if (!databaseUrl) { console.error('DATABASE_URL is required'); process.exit(1) }
if (!platformUrl) { console.error('PLATFORM_API_URL is required'); process.exit(1) }
if (!platformToken) { console.error('PLATFORM_API_TOKEN is required'); process.exit(1) }

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) })
const platform = createPlatformClient({ baseUrl: platformUrl, token: platformToken })

/**
 * Iterates over all Store records, pushing each store's install status and subscription
 * state to the Platform API. Skips actual API calls in --dry-run mode and only prints
 * what would be synced. Errors are caught per-store so a single failure doesn't abort
 * the whole backfill.
 */
async function main() {
  const stores = await db.store.findMany({ include: { plan: true } })
  console.log(`Found ${stores.length} store(s). Dry-run: ${isDryRun}`)

  let ok = 0
  let failed = 0

  for (const store of stores) {
    const status = store.uninstalledAt ? 'uninstalled' : 'installed'
    const scopes = store.scope ? store.scope.split(' ').filter(Boolean) : []

    try {
      if (!isDryRun) {
        await platform.upsertInstall('widget-creator', store.storeHash, {
          platform: 'bigcommerce',
          appName: 'Widget Creator',
          status,
          scopes,
          accessTokenEncrypted: store.accessToken ?? undefined,
        })
      }

      const plan = store.plan
      if (plan) {
        const subscriptionStatus = plan.billingStatus.toLowerCase()
        if (!isDryRun) {
          await platform.upsertSubscription('widget-creator', store.storeHash, {
            platform: 'bigcommerce',
            appName: 'Widget Creator',
            source: 'bigcommerce-unified-billing',
            status: subscriptionStatus,
            planId: plan.tier.toLowerCase(),
            productLevel: plan.tier.toLowerCase(),
            externalId: plan.subscriptionId ?? undefined,
            currentPeriodEnd: plan.currentPeriodEnd?.toISOString(),
            trialEndsAt: plan.trialEndsAt?.toISOString(),
          })
        }
      }

      const planLabel = plan ? `${plan.tier}/${plan.billingStatus}` : 'no plan'
      console.log(`  ✓ ${store.storeHash} — ${status}, ${planLabel}`)
      ok++
    } catch (err) {
      console.error(`  ✗ ${store.storeHash}:`, err instanceof Error ? err.message : err)
      failed++
    }
  }

  console.log(`\nDone: ${ok} succeeded, ${failed} failed`)
}

main().finally(() => db.$disconnect())
