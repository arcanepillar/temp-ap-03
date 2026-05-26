/**
 * @module platform
 *
 * Platform-level lifecycle hooks and context aggregation for Widget Creator.
 * Handles three concerns:
 *
 * 1. **Install/uninstall sync** — queues Platform API events and sends CRM/email
 *    lifecycle notifications (welcome, goodbye) when the app is installed or removed.
 *
 * 2. **Platform context** — fetches and merges Platform API store context (installed apps,
 *    campaign eligibility) with CMS marketing content for the /api/platform/context endpoint.
 *    The two fetches run concurrently; a slow CMS never blocks context delivery.
 *
 * 3. **Notification clients** — email (Resend) and CRM (Brevo) clients are initialized
 *    per-call from env vars. Returning null when env vars are absent avoids conditional
 *    env checks scattered across callers.
 *
 * All notification calls are fire-and-forget (`.catch(() => ...)`) so transient external
 * API failures never break install/load flows.
 */
import { createCrmClient, createEmailClient } from '@arcane/notifications';
import {
    createPlatformClient,
    PlatformClientError,
    type AppInstallSummary,
    type StoreRecord,
    type SubscriptionRecord,
} from '@arcane/platform-client';
import type { SessionProps } from '@/types';
import {
    filterAppMarketingContent,
    loadAppMarketingContent,
    type RenderableBanner,
    type RenderablePromotion,
} from './app-content';
import { encryptAccessToken } from './encryption';
import { logger } from './logger';
import { enqueuePlatformSyncEvent, schedulePlatformSyncFlush } from './platform-sync';

const APP_SLUG = 'widget-creator';
const APP_NAME = 'Widget Creator';
const COMPANION_SLUG = 'duplicator';
// Brevo attribute prefix — must match pre-created attributes in Brevo dashboard
const CRM_ATTRIBUTE_PREFIX = 'WIDGET_CREATOR';

/**
 * Extracts the store hash from a session payload. BC sends it as `store_hash` in
 * install callbacks, but as the second segment of `context` (e.g. "store/abc123")
 * in load and verify callbacks.
 */
const getStoreHash = ({ context, store_hash: storeHash, sub }: SessionProps) => {
    if (storeHash) return storeHash;

    const contextString = String(context ?? sub ?? '');
    return contextString.split('/')[1] || '';
};

const getPlatformClient = () => {
    const baseUrl = process.env.PLATFORM_API_URL;
    const token = process.env.PLATFORM_API_TOKEN;

    if (!baseUrl || !token) {
        return null;
    }

    return createPlatformClient({ baseUrl, token });
};

// Notification clients are initialized independently of the Platform API null guard.
// A valid production config has RESEND_API_KEY set but no PLATFORM_API_URL.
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
    return createCrmClient({
        apiKey,
        attributePrefix: CRM_ATTRIBUTE_PREFIX,
        listIds: { active, trialing, churned },
    });
};

/** Logs a Platform API sync failure without re-throwing. Used for fire-and-forget operations. */
const reportPlatformSyncFailure = (operation: string) => {
    logger.warn({ operation }, `Platform API ${operation} sync failed`);
};

const reportNotificationFailure = (operation: string) => {
    // Never log email addresses or API keys — just the operation name
    logger.warn({ operation }, `Notification ${operation} failed`);
};

/**
 * Syncs an install or app-load event to the Platform API and fires lifecycle
 * notifications on first install. The `source` discriminant prevents welcome emails
 * from resending on every page load — only `install` events trigger notifications.
 *
 * @param source - 'install' on first OAuth callback; 'load' on every subsequent open.
 */
export async function syncPlatformInstall(session: SessionProps, source: 'install' | 'load') {
    const client = getPlatformClient();
    const storeHash = getStoreHash(session);

    if (client && storeHash) {
        try {
            await enqueuePlatformSyncEvent('install', {
                accessTokenEncrypted: session.access_token
                    ? encryptAccessToken(session.access_token)
                    : undefined,
                appSlug: APP_SLUG,
                appName: APP_NAME,
                installedAt: source === 'install' ? new Date().toISOString() : undefined,
                lastOpenedAt: new Date().toISOString(),
                ownerEmail: session.owner?.email ?? session.user?.email,
                scopes: session.scope ? session.scope.split(/\s+/).filter(Boolean) : undefined,
                source,
                status: 'installed',
                storeHash,
            });
            schedulePlatformSyncFlush();
        } catch {
            reportPlatformSyncFailure(source);
        }
    }

    // Fire lifecycle notifications independently — never sync on load, only on install
    if (source === 'install') {
        const ownerEmail = session.owner?.email ?? session.user?.email;
        const ownerName = session.owner?.username ?? session.user?.username;

        if (ownerEmail) {
            const emailClient = getEmailClient();
            if (emailClient) {
                emailClient
                    .sendWelcome({ to: ownerEmail, appName: APP_NAME, ownerName })
                    .catch(() => reportNotificationFailure('welcome-email'));
            }

            const crmClient = getCrmClient();
            if (crmClient) {
                crmClient
                    .upsertActiveInstall({
                        email: ownerEmail,
                        // V1: always treat installs as first-install for CRM purposes.
                        // A reinstall will refresh FIRST_INSTALL_AT, which is an acceptable
                        // V1 limitation. Proper detection requires pre-setSession DB snapshot.
                        isFirstInstall: true,
                        installedAt: new Date(),
                        ownerName,
                    })
                    .catch(() => reportNotificationFailure('crm-install'));
            }
        }
    }
}

/**
 * Queues an uninstall event for Platform API and fires goodbye notifications.
 * Called from the /api/uninstall BC callback after the DB records are cleared.
 * All notification calls are fire-and-forget so a slow email server cannot
 * cause the uninstall callback to timeout.
 */
export async function syncPlatformUninstall(session: SessionProps) {
    const ownerEmail = session.owner?.email ?? session.user?.email;
    const ownerName = session.owner?.username ?? session.user?.username;
    const storeHash = getStoreHash(session);

    const client = getPlatformClient();

    if (client && storeHash) {
        try {
            await enqueuePlatformSyncEvent('uninstall', {
                appSlug: APP_SLUG,
                storeHash,
            });
            schedulePlatformSyncFlush();
        } catch {
            reportPlatformSyncFailure('uninstall');
        }
    }

    if (ownerEmail) {
        const emailClient = getEmailClient();
        if (emailClient) {
            emailClient
                .sendGoodbye({ to: ownerEmail, appName: APP_NAME, ownerName })
                .catch(() => reportNotificationFailure('goodbye-email'));
        }

        const crmClient = getCrmClient();
        if (crmClient) {
            crmClient
                .markChurned({ email: ownerEmail, uninstalledAt: new Date() })
                .catch(() => reportNotificationFailure('crm-uninstall'));
        }
    }
}

export type PlatformContext = {
    banners: RenderableBanner[];
    cmsAvailable: boolean;
    eligibleCampaignKeys: string[];
    eligibilityKnown: boolean;
    installedApps: AppInstallSummary[];
    missingApps: string[];
    platformAvailable: boolean;
    promotions: RenderablePromotion[];
    store: StoreRecord | null;
    companionApp: SubscriptionRecord | null;
};

/**
 * Returns a safe empty PlatformContext for use when the Platform API is unavailable,
 * not configured, or returns 404 (store not yet registered). The `platformAvailable`
 * flag lets the UI distinguish "unavailable" from "store not found" for diagnostic
 * purposes without leaking implementation details to components.
 */
const unavailablePlatformContext = (
    platformAvailable = false,
    content = {
        banners: [] as RenderableBanner[],
        cmsAvailable: false,
        promotions: [] as RenderablePromotion[],
    },
): PlatformContext => ({
    banners: content.banners,
    cmsAvailable: content.cmsAvailable,
    companionApp: null,
    eligibleCampaignKeys: [],
    eligibilityKnown: false,
    installedApps: [],
    missingApps: [],
    platformAvailable,
    promotions: content.promotions,
    store: null,
});

/**
 * Fetches the Platform API context for a store and merges it with CMS marketing
 * content. The CMS fetch and the Platform API call run concurrently; a 404 from
 * the Platform API means the store hasn't been registered yet (common during backfill)
 * and is treated as unavailable rather than an error. Other Platform API errors are
 * logged and fall back to the empty context so the billing page still renders.
 *
 * Eligibility keys from the Platform API are used to filter campaign-gated banners
 * and promotions before they reach the client.
 */
export async function getPlatformContext(storeHash: string): Promise<PlatformContext> {
    const contentPromise = loadAppMarketingContent(APP_SLUG);
    const client = getPlatformClient();

    if (!client) {
        const content = filterAppMarketingContent(await contentPromise, {
            eligibleCampaignKeys: [],
            eligibilityKnown: false,
        });
        return unavailablePlatformContext(false, content);
    }

    try {
        const { context } = await client.getStoreContext(storeHash, APP_SLUG);
        const content = filterAppMarketingContent(await contentPromise, {
            eligibleCampaignKeys: context.eligibleCampaignKeys,
            eligibilityKnown: true,
        });

        return {
            banners: content.banners,
            cmsAvailable: content.cmsAvailable,
            companionApp: context.subscriptions.find(
                (subscription) => subscription.appSlug === COMPANION_SLUG,
            ) ?? null,
            eligibleCampaignKeys: context.eligibleCampaignKeys,
            eligibilityKnown: true,
            installedApps: context.installedApps,
            missingApps: context.missingApps,
            platformAvailable: true,
            promotions: content.promotions,
            store: context.store,
        };
    } catch (error) {
        const content = filterAppMarketingContent(await contentPromise, {
            eligibleCampaignKeys: [],
            eligibilityKnown: false,
        });

        if (error instanceof PlatformClientError && error.status === 404) {
            return unavailablePlatformContext(true, content);
        }

        reportPlatformSyncFailure('context');
        return unavailablePlatformContext(false, content);
    }
}
