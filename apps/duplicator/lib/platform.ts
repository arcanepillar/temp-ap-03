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

const APP_SLUG = 'duplicator';
const APP_NAME = 'Duplicator';
const COMPANION_SLUG = 'widgets';
// Brevo attribute prefix — must match pre-created attributes in Brevo dashboard
const CRM_ATTRIBUTE_PREFIX = 'DUPLICATOR';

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

const reportPlatformSyncFailure = (operation: string) => {
    logger.warn({ operation }, `Platform API ${operation} sync failed`);
};

const reportNotificationFailure = (operation: string) => {
    // Never log email addresses or API keys — just the operation name
    logger.warn({ operation }, `Notification ${operation} failed`);
};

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
