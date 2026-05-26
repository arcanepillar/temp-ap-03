import { createCrmClient, createEmailClient } from '@arcane/notifications';
import { createPlatformClient } from '@arcane/platform-client';
import prisma from '@/lib/prisma';
import { logger } from '@/lib/logger';

const APP_NAME = 'Duplicator';
const CRM_ATTRIBUTE_PREFIX = 'DUPLICATOR';

const TIER_RANK: Record<string, number> = { free: 0, starter: 1, pro: 2, plus: 3 };

const reportNotificationFailure = (operation: string) => {
    logger.warn({ operation }, `Billing notification ${operation} failed`);
};

const getEmailClient = () => {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.NOTIFICATIONS_FROM_EMAIL;
    if (!apiKey || !from) return null;
    return createEmailClient({ apiKey, from });
};

const getCrmClient = () => {
    const apiKey = process.env.BREVO_API_KEY;
    const active = Number(process.env.BREVO_LIST_ID_ACTIVE);
    const trialing = Number(process.env.BREVO_LIST_ID_TRIALING);
    const churned = Number(process.env.BREVO_LIST_ID_CHURNED);
    if (!apiKey || !active || !trialing || !churned) return null;
    return createCrmClient({ apiKey, attributePrefix: CRM_ATTRIBUTE_PREFIX, listIds: { active, trialing, churned } });
};

async function getOwnerEmail(storeHash: string): Promise<string | null> {
    // Local DB first — avoids Platform API dependency for billing events
    const store = await prisma.store.findUnique({
        where: { storeHash },
        select: { adminId: true },
    });

    if (store?.adminId) {
        const user = await prisma.user.findUnique({
            where: { userId: store.adminId },
            select: { email: true },
        });
        if (user?.email) return user.email;
    }

    // Fallback to Platform API if local lookup found nothing
    const baseUrl = process.env.PLATFORM_API_URL;
    const token = process.env.PLATFORM_API_TOKEN;
    if (!baseUrl || !token) return null;

    try {
        const client = createPlatformClient({ baseUrl, token });
        const { store: platformStore } = await client.getStore(storeHash);
        return platformStore.ownerEmail ?? null;
    } catch {
        return null;
    }
}

export interface BillingTransition {
    storeHash: string;
    oldStatus: string | null;
    newStatus: string;
    oldTier: string;
    newTier: string;
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
}

export async function sendBillingLifecycleNotification(transition: BillingTransition): Promise<void> {
    const { storeHash, oldStatus, newStatus, oldTier, newTier, trialEndsAt, currentPeriodEnd } = transition;

    // Skip if nothing meaningful changed — guards against duplicate webhook deliveries
    const statusChanged = oldStatus !== newStatus;
    const tierUpgraded =
        newStatus === 'active' &&
        (TIER_RANK[newTier] ?? 0) > (TIER_RANK[oldTier] ?? 0);

    if (!statusChanged && !tierUpgraded) return;

    const ownerEmail = await getOwnerEmail(storeHash);
    if (!ownerEmail) return;

    const emailClient = getEmailClient();
    const crmClient = getCrmClient();

    if (newStatus === 'trialing' && oldStatus !== 'trialing') {
        if (emailClient && trialEndsAt) {
            emailClient
                .sendTrialStarted({ to: ownerEmail, appName: APP_NAME, trialEndsAt })
                .catch(() => reportNotificationFailure('trial-started-email'));
        }
        if (crmClient && trialEndsAt) {
            crmClient
                .updateTrialing({ email: ownerEmail, trialEndsAt, tier: newTier })
                .catch(() => reportNotificationFailure('crm-trialing'));
        }
        return;
    }

    if (tierUpgraded) {
        if (emailClient) {
            emailClient
                .sendPlanUpgraded({ to: ownerEmail, appName: APP_NAME, newTier, currentPeriodEnd })
                .catch(() => reportNotificationFailure('plan-upgraded-email'));
        }
        if (crmClient) {
            crmClient
                .updatePlanTier({ email: ownerEmail, tier: newTier })
                .catch(() => reportNotificationFailure('crm-plan-tier'));
        }
        return;
    }

    if (newStatus === 'past_due' && oldStatus !== 'past_due') {
        if (emailClient) {
            emailClient
                .sendPaymentFailed({ to: ownerEmail, appName: APP_NAME })
                .catch(() => reportNotificationFailure('payment-failed-email'));
        }
        return;
    }

    if (newStatus === 'cancelled' && oldStatus !== 'cancelled') {
        if (emailClient) {
            emailClient
                .sendSubscriptionCancelled({ to: ownerEmail, appName: APP_NAME })
                .catch(() => reportNotificationFailure('subscription-cancelled-email'));
        }
        if (crmClient) {
            crmClient
                .markChurned({ email: ownerEmail, uninstalledAt: new Date() })
                .catch(() => reportNotificationFailure('crm-cancelled'));
        }
    }
}
