/**
 * @module plans
 * Canvas V2 billing-plan persistence helpers. The editor is always available;
 * these rows only drive per-channel target creation and publish quotas.
 */
import type { PrismaClient } from '@/lib/generated/prisma/client';
import { getOptionalPrismaClient } from './prisma';

export interface CanvasPlanRecord {
  billingStatus: string;
  storeHash: string;
  tier: string;
}

const memoryPlans = new Map<string, CanvasPlanRecord>();

/** Ensures a store has a plan row after install/load or first API access. */
export async function getOrCreateCanvasPlan(storeHash: string): Promise<CanvasPlanRecord> {
  const prisma = getOptionalPrismaClient();
  if (prisma) return getOrCreatePrismaPlan(prisma, storeHash);

  const existing = memoryPlans.get(storeHash);
  if (existing) return existing;

  const plan = {
    billingStatus: 'active',
    storeHash,
    tier: process.env.CANVAS_V2_DEV_PLAN_TIER ?? 'starter',
  };
  memoryPlans.set(storeHash, plan);
  return plan;
}

/** Updates the store's active plan after a completed billing checkout or dev activation. */
export async function updateCanvasPlan(input: {
  billingStatus?: string;
  storeHash: string;
  subscriptionId?: string | null;
  tier: string;
}): Promise<CanvasPlanRecord> {
  const prisma = getOptionalPrismaClient();
  if (prisma) {
    await prisma.store.upsert({
      create: { storeHash: input.storeHash },
      update: {},
      where: { storeHash: input.storeHash },
    });
    const plan = await prisma.plan.upsert({
      create: {
        billingStatus: input.billingStatus ?? 'active',
        storeHash: input.storeHash,
        subscriptionId: input.subscriptionId ?? null,
        tier: input.tier,
      },
      update: {
        billingStatus: input.billingStatus ?? 'active',
        subscriptionId: input.subscriptionId ?? undefined,
        tier: input.tier,
      },
      where: { storeHash: input.storeHash },
    });

    return {
      billingStatus: plan.billingStatus,
      storeHash: plan.storeHash,
      tier: plan.tier,
    };
  }

  const plan = {
    billingStatus: input.billingStatus ?? 'active',
    storeHash: input.storeHash,
    tier: input.tier,
  };
  memoryPlans.set(input.storeHash, plan);
  return plan;
}

/** Creates the parent Store row and the default Plan row in one idempotent path. */
async function getOrCreatePrismaPlan(prisma: PrismaClient, storeHash: string): Promise<CanvasPlanRecord> {
  await prisma.store.upsert({
    create: { storeHash },
    update: {},
    where: { storeHash },
  });
  const plan = await prisma.plan.upsert({
    create: { storeHash },
    update: {},
    where: { storeHash },
  });

  return {
    billingStatus: plan.billingStatus,
    storeHash: plan.storeHash,
    tier: plan.tier,
  };
}
