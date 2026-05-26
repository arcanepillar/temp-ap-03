/**
 * @module server/bigcommerce-content-routes
 *
 * BC content API proxy routes. All requests are authenticated via the app session cookie.
 * These routes call BigCommerce REST APIs (channels, pages, entities, regions) and return
 * normalized results to the SPA, keeping BC API credentials server-side.
 *
 * Channel snapshot side-effect:
 * - `/api/bc/channels` fires a fire-and-forget Platform API channel snapshot whenever
 *   the channel list is fetched. This keeps the Platform API informed of which channels
 *   the merchant has without a dedicated sync job.
 *
 * Channel activate validation:
 * - `/api/bc/channels/activate` enforces plan-level channel limits server-side — only
 *   allows removing channels from an existing allowlist (adding channels requires checkout).
 */
import type { Hono } from 'hono';
import { filterEligibleBillableChannels } from '@arcane/billing';
import type { NormalizedEntity, listChannels } from '@/lib/services/bigcommerce-content';
import { createHttpError, errorResponse, jsonResponse, parsePositiveInteger } from './http';

const APP_SLUG = 'widget-creator';

type BigCommerceChannels = Awaited<ReturnType<typeof listChannels>>;

const getSession = async (request: Request) => {
    const { getSessionFromRequest } = await import('@/lib/auth');
    return getSessionFromRequest(request);
};

const requireAccessToken = (accessToken: string | null | undefined) => {
    if (!accessToken) throw createHttpError(401, 'Store has no access token.');
    return accessToken;
};

const getSearchParams = (request: Request) => new URL(request.url).searchParams;

/**
 * Fire-and-forget: records a channel snapshot in the Platform API outbox after a successful
 * channel list fetch. Skipped when Platform API env vars are absent. Errors are silently
 * swallowed so they cannot fail the channels API response.
 */
function enqueueChannelSnapshot(storeHash: string, channels: BigCommerceChannels) {
    if (!process.env.PLATFORM_API_URL || !process.env.PLATFORM_API_TOKEN) return;

    import('@/lib/platform-sync').then(({ enqueuePlatformSyncEvent, schedulePlatformSyncFlush }) => {
        enqueuePlatformSyncEvent('channel_snapshot', {
            appSlug: APP_SLUG,
            storeHash,
            channels: channels.map((channel) => ({
                channelId: String(channel.id),
                channelName: channel.name,
                channelPlatform: channel.platform,
                isListableFromUi: channel.is_listable_from_ui,
                lastSeenAt: new Date().toISOString(),
                platformChannelType: channel.type,
                rawPayload: channel as unknown as Record<string, unknown>,
                status: channel.status,
            })),
        }).then(() => schedulePlatformSyncFlush()).catch(() => undefined);
    }).catch(() => undefined);
}

/**
 * Registers all BC content proxy routes on the Hono app:
 * - GET  /api/bc/channels         — list merchant channels with eligibility flags
 * - PATCH /api/bc/channels/activate — update the activated channel allowlist (paid plans)
 * - GET  /api/bc/entities         — list BC entities by type (page/category/product/brand/blog)
 * - GET  /api/bc/pages            — list channel pages (alias for entity type=page)
 * - GET  /api/bc/regions          — list widget regions for a page template file
 */
export function registerBigCommerceContentRoutes(app: Hono) {
    app.get('/api/bc/channels', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const { listChannels } = await import('@/lib/services/bigcommerce-content');
            const channels = await listChannels(accessToken, session.storeHash);

            enqueueChannelSnapshot(session.storeHash, channels);

            return jsonResponse({
                data: channels,
                eligibleChannelIds: filterEligibleBillableChannels(channels).map((channel) => channel.id),
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.patch('/api/bc/channels/activate', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const body = await context.req.json() as { channelIds?: unknown };

            if (!Array.isArray(body.channelIds)) {
                throw createHttpError(400, 'channelIds must be an array.');
            }

            const channelIds = body.channelIds as number[];

            if (channelIds.some((id) => typeof id !== 'number' || !Number.isInteger(id) || id < 1)) {
                throw createHttpError(400, 'channelIds must be an array of positive integers.');
            }

            const { getOrCreatePlan, setActivatedChannels } = await import('@/lib/db');
            const plan = await getOrCreatePlan(session.storeHash);

            if (plan.tier === 'free') {
                throw createHttpError(403, 'Free plans cannot configure a channel allowlist.');
            }

            if (channelIds.length > plan.channelCount) {
                throw createHttpError(
                    403,
                    `Your plan allows ${plan.channelCount} channel${plan.channelCount !== 1 ? 's' : ''}. You selected ${channelIds.length}.`,
                );
            }

            if (plan.activatedChannelIds.length > 0) {
                const existingSet = new Set(plan.activatedChannelIds);
                const addedChannels = channelIds.filter((id) => !existingSet.has(id));
                if (addedChannels.length > 0) {
                    throw createHttpError(
                        403,
                        'Adding new channels requires a billing checkout. You can only remove channels from your current selection here.',
                    );
                }
            }

            const updated = await setActivatedChannels(session.storeHash, channelIds);
            return jsonResponse({ activatedChannelIds: updated.activatedChannelIds });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/bc/entities', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const searchParams = getSearchParams(context.req.raw);
            const type = searchParams.get('type');
            const channelId = parsePositiveInteger(searchParams.get('channel_id') ?? '1', 'channel_id');
            const keyword = searchParams.get('keyword') ?? undefined;
            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            const {
                listBlogPosts,
                listBrands,
                listCategories,
                listPages,
                listProducts,
            } = await import('@/lib/services/bigcommerce-content');

            let entities: NormalizedEntity[] = [];

            switch (type) {
                case 'page': {
                    await assertPlanCoversChannel(accessToken, session.storeHash, channelId);
                    const pages = await listPages(accessToken, session.storeHash, channelId);
                    entities = pages.map(({ id, name }) => ({ id, name }));
                    break;
                }
                case 'category':
                    entities = await listCategories(accessToken, session.storeHash);
                    break;
                case 'product':
                    entities = await listProducts(accessToken, session.storeHash, keyword);
                    break;
                case 'brand':
                    entities = await listBrands(accessToken, session.storeHash);
                    break;
                case 'blog':
                    entities = await listBlogPosts(accessToken, session.storeHash);
                    break;
                default:
                    throw createHttpError(400, `Unknown entity type: ${type}. Expected page|category|product|brand|blog.`);
            }

            return jsonResponse({ data: entities });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/bc/pages', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const channelId = getSearchParams(context.req.raw).get('channel_id');
            if (!channelId) throw createHttpError(400, 'channel_id is required.');

            const parsedChannelId = parsePositiveInteger(channelId, 'channel_id');
            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            const { listPages } = await import('@/lib/services/bigcommerce-content');

            await assertPlanCoversChannel(accessToken, session.storeHash, parsedChannelId);
            const pages = await listPages(accessToken, session.storeHash, parsedChannelId);
            return jsonResponse({ data: pages });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/bc/regions', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const templateFile = getSearchParams(context.req.raw).get('template_file');
            if (!templateFile) throw createHttpError(400, 'template_file is required.');

            const { getRegions } = await import('@/lib/services/bigcommerce-content');
            const regions = await getRegions(accessToken, session.storeHash, templateFile);
            return jsonResponse({ data: regions });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
