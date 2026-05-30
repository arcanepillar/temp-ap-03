/**
 * @module server/internal-routes
 *
 * Internal/cron-only API routes that are not part of the public app surface. All endpoints
 * require a `CRON_SECRET` Bearer token (if the env var is set) so they can be called by
 * Railway cron jobs without exposing them to arbitrary web traffic.
 *
 * Route summary:
 * - POST /api/internal/platform-sync      — flushes the Platform API outbox queue
 * - POST /api/internal/rollup             — aggregates daily AppEvent metrics and prunes old records
 * - POST /api/internal/trial-reminders    — sends trial-ending reminder emails to trialing stores
 * - POST /api/internal/cancel-reminders   — sends upcoming-cancellation reminder emails to stores with a scheduled cancel
 *
 * REMINDER_DAYS controls how many days before trial end an email is sent.
 * RETENTION_DAYS controls how long raw AppEvent rows are kept before pruning.
 */
import type { Hono } from 'hono';
import { captureError } from '@arcane/error-reporter/node';
import { jsonResponse } from './http';

const APP_NAME = 'Widget Creator';
const APP_SLUG = 'widget-creator';
const REMINDER_DAYS = 3;
const RETENTION_DAYS = 90;

/**
 * Returns true when the request is authorized to call internal routes.
 * When `CRON_SECRET` is set, the Authorization header must be `Bearer <CRON_SECRET>`.
 * When the env var is absent (local dev), all requests are allowed through.
 */
function isAuthorized(request: Request) {
    const cronSecret = process.env.CRON_SECRET;
    return !cronSecret || request.headers.get('authorization') === `Bearer ${cronSecret}`;
}

/**
 * Returns the UTC start and end boundaries for a given date's full day.
 * Used to scope metric aggregation queries to a precise 24-hour window regardless
 * of the server's local timezone.
 */
function getUTCDayBounds(date: Date): { start: Date; end: Date } {
    const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    return { start, end };
}

async function getEmailClient() {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.NOTIFICATIONS_FROM_EMAIL;
    if (!apiKey || !from) return null;
    const { createEmailClient } = await import('@arcane/notifications');
    return createEmailClient({ apiKey, from });
}

/** Registers all internal/cron route handlers on the Hono application instance. */
export function registerInternalRoutes(app: Hono) {
    app.post('/api/internal/platform-sync', async (context) => {
        if (!isAuthorized(context.req.raw)) {
            return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const limitParam = new URL(context.req.url).searchParams.get('limit');
        const limit = limitParam ? Number(limitParam) : undefined;

        if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100)) {
            return jsonResponse({ error: 'Invalid limit parameter' }, 400);
        }

        try {
            const { processPlatformSyncBatch } = await import('../../lib/platform-sync');
            return jsonResponse(await processPlatformSyncBatch(limit));
        } catch (error) {
            captureError(error, { operation: 'platform-sync' });
            return jsonResponse({ error: 'Platform sync failed' }, 500);
        }
    });

    app.post('/api/internal/rollup', async (context) => {
        if (!isAuthorized(context.req.raw)) {
            return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const dateParam = new URL(context.req.url).searchParams.get('date');
        let targetDate: Date;
        if (dateParam) {
            targetDate = new Date(`${dateParam}T00:00:00Z`);
            if (Number.isNaN(targetDate.getTime())) {
                return jsonResponse({ error: 'Invalid date parameter' }, 400);
            }
        } else {
            targetDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
        }

        const { start, end } = getUTCDayBounds(targetDate);

        try {
            const [{ default: prisma }, { logger }] = await Promise.all([
                import('../../lib/prisma'),
                import('../../lib/logger'),
            ]);
            const grouped = await prisma.appEvent.groupBy({
                _count: { id: true },
                by: ['eventType'],
                where: {
                    appSlug: APP_SLUG,
                    occurredAt: { gte: start, lt: end },
                },
            });

            const metrics: Record<string, number> = {};
            for (const row of grouped) {
                metrics[row.eventType] = row._count.id;
            }

            if (process.env.PLATFORM_API_URL && process.env.PLATFORM_API_TOKEN) {
                const { enqueuePlatformSyncEvent, schedulePlatformSyncFlush } = await import('../../lib/platform-sync');
                await enqueuePlatformSyncEvent('usage_summary', {
                    appSlug: APP_SLUG,
                    metrics,
                    periodEnd: end.toISOString(),
                    periodStart: start.toISOString(),
                    storeHash: '__aggregate__',
                });
                schedulePlatformSyncFlush();
            }

            const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
            const { count: pruned } = await prisma.appEvent.deleteMany({
                where: { appSlug: APP_SLUG, occurredAt: { lt: cutoff } },
            });

            logger.info(
                { appSlug: APP_SLUG, date: start.toISOString().slice(0, 10), pruned },
                'Rollup complete',
            );

            return jsonResponse({ date: start.toISOString().slice(0, 10), metrics, pruned });
        } catch (error) {
            captureError(error, { appSlug: APP_SLUG, operation: 'rollup' });
            const { logger } = await import('../../lib/logger');
            logger.error({}, error instanceof Error ? error.message : String(error));
            return jsonResponse({ error: 'Rollup failed' }, 500);
        }
    });

    app.post('/api/internal/trial-reminders', async (context) => {
        if (!isAuthorized(context.req.raw)) {
            return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const emailClient = await getEmailClient();
        if (!emailClient) {
            const { logger } = await import('../../lib/logger');
            logger.info({}, 'Trial reminder: email client not configured, skipping');
            return jsonResponse({ skipped: true, reason: 'email not configured' });
        }

        const now = new Date();
        const windowEnd = new Date(now.getTime() + REMINDER_DAYS * 24 * 60 * 60 * 1000);

        try {
            const [{ default: prisma }, { logger }] = await Promise.all([
                import('../../lib/prisma'),
                import('../../lib/logger'),
            ]);
            const plans = await prisma.plan.findMany({
                where: {
                    billingStatus: 'trialing',
                    trialEndsAt: { gt: now, lte: windowEnd },
                    lastTrialReminderSentAt: null,
                },
                select: {
                    storeHash: true,
                    trialEndsAt: true,
                    store: { select: { adminId: true } },
                },
            });

            let sent = 0;
            let skipped = 0;

            for (const plan of plans) {
                const adminId = plan.store?.adminId;
                if (!adminId || !plan.trialEndsAt) {
                    skipped++;
                    continue;
                }

                const user = await prisma.user.findUnique({
                    where: { userId: adminId },
                    select: { email: true, username: true },
                });

                if (!user?.email) {
                    skipped++;
                    continue;
                }

                try {
                    await emailClient.sendTrialReminder({
                        appName: APP_NAME,
                        ownerName: user.username ?? undefined,
                        to: user.email,
                        trialEndsAt: plan.trialEndsAt,
                    });

                    await prisma.plan.update({
                        data: { lastTrialReminderSentAt: now },
                        where: { storeHash: plan.storeHash },
                    });

                    sent++;
                } catch {
                    logger.warn(
                        { operation: 'sendTrialReminder', storeHash: plan.storeHash },
                        'Trial reminder send failed',
                    );
                    skipped++;
                }
            }

            logger.info({ sent, skipped, windowDays: REMINDER_DAYS }, 'Trial reminder run complete');
            return jsonResponse({ sent, skipped });
        } catch (error) {
            captureError(error, { operation: 'trial-reminders' });
            const { logger } = await import('../../lib/logger');
            logger.error({}, error instanceof Error ? error.message : String(error));
            return jsonResponse({ error: 'Trial reminder run failed' }, 500);
        }
    });

    /**
     * POST /api/internal/cancel-reminders
     * Sends a heads-up email to merchants who have scheduled a subscription cancellation
     * that will take effect within REMINDER_DAYS. Guards against duplicate sends with
     * `cancelReminderSentAt` — same pattern as trial-reminders.
     *
     * Intended to be called daily by the Railway cron. Requires CRON_SECRET bearer token.
     */
    app.post('/api/internal/cancel-reminders', async (context) => {
        if (!isAuthorized(context.req.raw)) {
            return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const emailClient = await getEmailClient();
        if (!emailClient) {
            const { logger } = await import('../../lib/logger');
            logger.info({}, 'Cancel reminder: email client not configured, skipping');
            return jsonResponse({ skipped: true, reason: 'email not configured' });
        }

        const now = new Date();
        const windowEnd = new Date(now.getTime() + REMINDER_DAYS * 24 * 60 * 60 * 1000);

        try {
            const [{ default: prisma }, { logger }] = await Promise.all([
                import('../../lib/prisma'),
                import('../../lib/logger'),
            ]);

            // Find stores with a scheduled cancellation date approaching within the window
            // that haven't had a reminder sent yet for this cancellation cycle.
            const plans = await prisma.plan.findMany({
                where: {
                    cancelScheduledAt: { gt: now, lte: windowEnd },
                    cancelReminderSentAt: null,
                },
                select: {
                    storeHash: true,
                    cancelScheduledAt: true,
                    tier: true,
                    store: { select: { adminId: true } },
                },
            });

            let sent = 0;
            let skipped = 0;

            for (const plan of plans) {
                const adminId = plan.store?.adminId;
                if (!adminId || !plan.cancelScheduledAt) {
                    skipped++;
                    continue;
                }

                const user = await prisma.user.findUnique({
                    where: { userId: adminId },
                    select: { email: true, username: true },
                });

                if (!user?.email) {
                    skipped++;
                    continue;
                }

                try {
                    await emailClient.sendSubscriptionCancelled({
                        appName: APP_NAME,
                        ownerName: user.username ?? undefined,
                        to: user.email,
                    });

                    await prisma.plan.update({
                        data: { cancelReminderSentAt: now },
                        where: { storeHash: plan.storeHash },
                    });

                    sent++;
                } catch {
                    logger.warn(
                        { operation: 'sendCancelReminder', storeHash: plan.storeHash },
                        'Cancel reminder send failed',
                    );
                    skipped++;
                }
            }

            logger.info({ sent, skipped, windowDays: REMINDER_DAYS }, 'Cancel reminder run complete');
            return jsonResponse({ sent, skipped });
        } catch (error) {
            captureError(error, { operation: 'cancel-reminders' });
            const { logger } = await import('../../lib/logger');
            logger.error({}, error instanceof Error ? error.message : String(error));
            return jsonResponse({ error: 'Cancel reminder run failed' }, 500);
        }
    });
}
