import type { Hono } from 'hono';
import { filterEligibleBillableChannels } from '@arcane/billing';
import type { NormalizedEntity, listChannels } from '@/lib/services/bigcommerce-content';
import type { CreatePageData } from '@/types';
import { createHttpError, errorResponse, jsonResponse, parsePositiveInteger } from './http';

const APP_SLUG = 'duplicator';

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

    app.get('/api/bc/page-snapshot', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const searchParams = getSearchParams(context.req.raw);
            const templateFile = searchParams.get('template_file');
            const channelId = searchParams.get('channel_id');
            const entityId = searchParams.get('entity_id');

            if (!templateFile) throw createHttpError(400, 'template_file is required.');
            if (!channelId) throw createHttpError(400, 'channel_id is required.');

            const parsedChannelId = parsePositiveInteger(channelId, 'channel_id');
            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            const { getPageSnapshot } = await import('@/lib/services/bigcommerce-content');
            const { filterGlobalRegions } = await import('@/lib/services/duplication');

            await assertPlanCoversChannel(accessToken, session.storeHash, parsedChannelId);
            const snapshot = await getPageSnapshot(accessToken, session.storeHash, {
                channelId: parsedChannelId,
                templateFile,
                entityId: entityId ?? null,
            });

            return jsonResponse(filterGlobalRegions(snapshot));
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

    app.post('/api/bc/pages', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const body = await context.req.json() as Partial<CreatePageData>;
            const { type, name, url, is_visible, channel_id } = body;
            const channelId = parsePositiveInteger(channel_id, 'channel_id');

            if (!name) throw createHttpError(400, 'name is required.');
            if (!url) throw createHttpError(400, 'url is required.');

            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            const { createPage } = await import('@/lib/services/bigcommerce-content');

            await assertPlanCoversChannel(accessToken, session.storeHash, channelId);
            const page = await createPage(accessToken, session.storeHash, {
                type: type ?? 'page',
                name,
                url,
                is_visible: is_visible ?? true,
                channel_id: channelId,
            });

            return jsonResponse({ data: page }, 201);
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

    /**
     * Returns the store's registered widget templates. Used by the import panel's
     * cross-store widget-mapping step to match source widget names to destination UUIDs.
     */
    app.get('/api/bc/widget-templates', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);

            // channelId is required — template availability is channel-scoped in BC.
            const channelIdParam = getSearchParams(context.req.raw).get('channel_id');
            const channelId = parsePositiveInteger(channelIdParam ?? '', 'channel_id');

            const { listWidgetTemplatesForChannel } = await import('@/lib/services/bigcommerce-content');
            const templates = await listWidgetTemplatesForChannel(accessToken, session.storeHash, channelId);
            return jsonResponse({ data: templates });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
