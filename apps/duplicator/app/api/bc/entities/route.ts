import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError, parsePositiveInteger } from '@/lib/http';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';
import {
    listPages,
    listCategories,
    listProducts,
    listBrands,
    listBlogPosts,
} from '@/lib/services/bigcommerce-content';
import type { NormalizedEntity } from '@/lib/services/bigcommerce-content';

/**
 * Normalizes template-specific entity pickers into a single `{ data: [{ id, name }] }`
 * response shape, even though BigCommerce serves pages/catalog/blog through different APIs.
 */
export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const { searchParams } = request.nextUrl;
        const type = searchParams.get('type');
        const channelId = parsePositiveInteger(searchParams.get('channel_id') ?? '1', 'channel_id');
        const keyword = searchParams.get('keyword') ?? undefined;

        let entities: NormalizedEntity[] = [];

        switch (type) {
            case 'page': {
                await assertPlanCoversChannel(session.accessToken, session.storeHash, channelId);
                const pages = await listPages(session.accessToken, session.storeHash, channelId);
                entities = pages.map(({ id, name }) => ({ id, name }));
                break;
            }
            case 'category':
                entities = await listCategories(session.accessToken, session.storeHash);
                break;
            case 'product':
                entities = await listProducts(session.accessToken, session.storeHash, keyword);
                break;
            case 'brand':
                entities = await listBrands(session.accessToken, session.storeHash);
                break;
            case 'blog':
                entities = await listBlogPosts(session.accessToken, session.storeHash);
                break;
            default:
                throw createHttpError(400, `Unknown entity type: ${type}. Expected page|category|product|brand|blog.`);
        }

        return NextResponse.json({ data: entities });
    } catch (error) {
        return errorResponse(error);
    }
}
