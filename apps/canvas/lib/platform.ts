/**
 * @module lib/platform
 * Platform API lifecycle sync for the Canvas app.
 *
 * Syncs install/uninstall events to the shared Platform API so cross-app store
 * identity and subscription snapshots stay current. All Platform API calls are
 * best-effort — failures are logged and swallowed so BC lifecycle callbacks
 * always succeed locally even if Platform API is unreachable.
 */
import { createCrmClient, createEmailClient } from '@arcane/notifications';
import { createPlatformClient, PlatformClientError } from '@arcane/platform-client';
import type { SessionProps } from '@/types';
import { encryptAccessToken } from './encryption';
import { logger } from './logger';
import { enqueuePlatformSyncEvent, schedulePlatformSyncFlush } from './platform-sync';

const APP_SLUG = 'canvas';
const APP_NAME = 'Canvas';
const CRM_ATTRIBUTE_PREFIX = 'CANVAS';

const getStoreHash = ({ context, store_hash: storeHash, sub }: SessionProps) => {
    if (storeHash) return storeHash;
    const contextString = String(context ?? sub ?? '');
    return contextString.split('/')[1] || '';
};

const getPlatformClient = () => {
    const baseUrl = process.env.PLATFORM_API_URL;
    const token = process.env.PLATFORM_API_TOKEN;
    if (!baseUrl || !token) return null;
    return createPlatformClient({ baseUrl, token });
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
    logger.warn({ operation }, `Notification ${operation} failed`);
};

/**
 * Syncs install or load event to the Platform API outbox and fires welcome
 * email + CRM contact on first install.
 *
 * Called from `/api/auth` (install) and `/api/load` (load). Platform API
 * failures must never block the BC callback response.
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
 * Syncs uninstall event to Platform API and fires goodbye email + CRM churn.
 * Called from `/api/uninstall` after local store revocation.
 */
export async function syncPlatformUninstall(session: SessionProps) {
    const ownerEmail = session.owner?.email ?? session.user?.email;
    const ownerName = session.owner?.username ?? session.user?.username;
    const storeHash = getStoreHash(session);
    const client = getPlatformClient();

    if (client && storeHash) {
        try {
            await enqueuePlatformSyncEvent('uninstall', { appSlug: APP_SLUG, storeHash });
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

/**
 * Fetches store context from Platform API for the app shell (banners,
 * promotions, cross-app install status). Returns a safe empty context on
 * failure so the UI can degrade gracefully without a hard error.
 */
export async function getPlatformContext(storeHash: string) {
    const client = getPlatformClient();

    const empty = {
        banners: [],
        cmsAvailable: false,
        eligibleCampaignKeys: [],
        eligibilityKnown: false,
        installedApps: [],
        missingApps: [],
        platformAvailable: false,
        promotions: [],
        store: null,
    };

    if (!client) return empty;

    try {
        const { context } = await client.getStoreContext(storeHash, APP_SLUG);
        return {
            banners: [],
            cmsAvailable: false,
            eligibleCampaignKeys: context.eligibleCampaignKeys,
            eligibilityKnown: true,
            installedApps: context.installedApps,
            missingApps: context.missingApps,
            platformAvailable: true,
            promotions: [],
            store: context.store,
        };
    } catch (error) {
        if (error instanceof PlatformClientError && error.status === 404) {
            return { ...empty, platformAvailable: true };
        }
        reportPlatformSyncFailure('context');
        return empty;
    }
}
