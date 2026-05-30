/**
 * @module server/routes/custom-blocks-routes
 * Routes for merchant-saved reusable block sections.
 *
 * A custom block is a GrapesJS component JSON snapshot saved by the merchant
 * for reuse across pages. The payload lives in R2; this module handles the
 * metadata index in Postgres and issues presigned R2 URLs for reads.
 *
 * Routes:
 *   GET    /api/custom-blocks              — list all saved blocks for the store
 *   POST   /api/custom-blocks              — save current selection as a new block
 *   DELETE /api/custom-blocks/:id          — delete a saved block
 *
 * Auth: all routes require a valid session cookie.
 * Tier gate: saving new blocks requires Starter+. Free stores can see the UI
 * but are prompted to upgrade when they attempt to save.
 */
import type { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import { getSessionFromRequest } from '@/lib/auth';
import { listCustomBlocks, createCustomBlock, deleteCustomBlock, getOrCreatePlan } from '@/lib/db';
import { deleteObject, getPresignedReadUrl, uploadJson } from '@/lib/r2';
import { jsonResponse, errorResponse, createHttpError, parsePositiveInteger } from '../http';

export function registerCustomBlocksRoutes(app: Hono) {
    /**
     * Returns all saved custom blocks for the store, each with a short-lived
     * presigned R2 URL so the client can fetch the GrapesJS component JSON.
     */
    app.get('/api/custom-blocks', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const blocks = await listCustomBlocks(session.storeHash);

            // Issue presigned read URLs in parallel — one per block.
            const results = await Promise.all(
                blocks.map(async (block) => ({
                    id: block.id,
                    name: block.name,
                    thumbnail: block.thumbnail ?? null,
                    // Short-lived URL the client uses to fetch the component JSON.
                    componentJsonUrl: await getPresignedReadUrl(block.r2Key, { expiresIn: 3600 }),
                    createdAt: block.createdAt,
                })),
            );

            return jsonResponse(results);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Saves a GrapesJS component JSON blob as a new custom block.
     * Requires Starter+ — Free stores see an upgrade prompt in the UI.
     */
    app.post('/api/custom-blocks', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const plan = await getOrCreatePlan(session.storeHash);

            // Free tier cannot save custom blocks.
            if (plan.tier === 'free') {
                throw createHttpError(403, 'Custom blocks require a Starter plan or above. Upgrade to save reusable sections.');
            }

            const body = await context.req.json() as {
                name?: string;
                componentJson?: unknown;
                thumbnail?: string | null;
            };

            const name = typeof body.name === 'string' ? body.name.trim() : '';
            if (!name) throw createHttpError(400, 'name is required');
            if (!body.componentJson) throw createHttpError(400, 'componentJson is required');

            const blockId = randomUUID();
            const r2Key = `stores/${session.storeHash}/custom-blocks/${blockId}.json`;

            await uploadJson(r2Key, body.componentJson);

            const block = await createCustomBlock({
                storeHash: session.storeHash,
                name,
                r2Key,
                thumbnail: typeof body.thumbnail === 'string' ? body.thumbnail : undefined,
            });

            return jsonResponse({ id: block.id, name: block.name, createdAt: block.createdAt }, 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Deletes a custom block and its R2 payload.
     * The store hash guard in the DB query prevents cross-tenant deletion.
     */
    app.delete('/api/custom-blocks/:id', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const id = parsePositiveInteger(context.req.param('id'), 'id');

            // Fetch before deleting so we have the r2Key.
            const blocks = await listCustomBlocks(session.storeHash);
            const block = blocks.find((b) => b.id === id);

            if (!block) throw createHttpError(404, 'Custom block not found');

            // Delete R2 payload first — DB row is cheap to leave if R2 fails.
            await deleteObject(block.r2Key);

            await deleteCustomBlock(id, session.storeHash);

            return jsonResponse({ deleted: true });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
