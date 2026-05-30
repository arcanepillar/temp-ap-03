/**
 * @module server/routes/store-classes-routes
 * Store-level reusable class library routes.
 *
 * Project JSON still owns the classes actively used by a page. These routes add
 * a store-scoped library in private R2 so merchants can publish a class from one
 * page and import it into another page with its GrapesJS CSS rules intact.
 */
import type { Hono } from 'hono';
import { getSessionFromRequest } from '@/lib/auth';
import { getOrCreatePlan } from '@/lib/db';
import { downloadJson, headObject, uploadJson } from '@/lib/r2';
import { jsonResponse, errorResponse, createHttpError } from '../http';

interface StoreClassRecord {
    id: string;
    label: string;
    createdAt: string;
    updatedAt: string;
    cssRules: unknown[];
}

const CLASS_ID_PATTERN = /^ap-c-[a-z0-9-]+$/;
const MAX_STORE_CLASSES = 200;
const MAX_RULES_PER_CLASS = 50;

function storeClassesKey(storeHash: string): string {
    return `stores/${storeHash}/classes.json`;
}

function normalizeLabel(value: unknown): string {
    return typeof value === 'string' ? value.trim().slice(0, 80) : '';
}

function normalizeStoreClass(value: unknown, options: { touchUpdatedAt?: boolean } = {}): StoreClassRecord | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const input = value as Record<string, unknown>;
    const id = typeof input.id === 'string' ? input.id.trim() : '';
    const label = normalizeLabel(input.label);
    if (!CLASS_ID_PATTERN.test(id) || !label) return null;

    return {
        id,
        label,
        createdAt: typeof input.createdAt === 'string' ? input.createdAt : new Date().toISOString(),
        updatedAt: options.touchUpdatedAt || typeof input.updatedAt !== 'string'
            ? new Date().toISOString()
            : input.updatedAt,
        cssRules: Array.isArray(input.cssRules) ? input.cssRules.slice(0, MAX_RULES_PER_CLASS) : [],
    };
}

async function readStoreClasses(storeHash: string): Promise<StoreClassRecord[]> {
    const key = storeClassesKey(storeHash);
    const existing = await headObject(key);
    if (!existing) return [];

    const data = await downloadJson<{ classes?: unknown[] }>(key);
    return (Array.isArray(data.classes) ? data.classes : [])
        .map((item) => normalizeStoreClass(item))
        .filter((item): item is StoreClassRecord => item !== null)
        .slice(0, MAX_STORE_CLASSES);
}

async function writeStoreClasses(storeHash: string, classes: StoreClassRecord[]): Promise<void> {
    await uploadJson(storeClassesKey(storeHash), {
        version: 1,
        updatedAt: new Date().toISOString(),
        classes: classes.slice(0, MAX_STORE_CLASSES),
    });
}

export function registerStoreClassesRoutes(app: Hono) {
    /** Lists all store-level reusable classes for the current store. */
    app.get('/api/classes', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            return jsonResponse(await readStoreClasses(session.storeHash));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Upserts one class into the store-level library. Starter+ only. */
    app.post('/api/classes', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const plan = await getOrCreatePlan(session.storeHash);
            if (plan.tier === 'free') {
                throw createHttpError(403, 'Reusable store classes require a Starter plan or above.');
            }

            const body = await context.req.json() as { classDef?: unknown };
            const classDef = normalizeStoreClass(body.classDef, { touchUpdatedAt: true });
            if (!classDef) throw createHttpError(400, 'A valid Canvas class definition is required.');

            const existing = await readStoreClasses(session.storeHash);
            const withoutCurrent = existing.filter((item) => item.id !== classDef.id);
            const previous = existing.find((item) => item.id === classDef.id);
            const next: StoreClassRecord = {
                ...classDef,
                createdAt: previous?.createdAt ?? classDef.createdAt,
            };
            const classes = [next, ...withoutCurrent].slice(0, MAX_STORE_CLASSES);
            await writeStoreClasses(session.storeHash, classes);

            return jsonResponse(next, previous ? 200 : 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Renames a store-level class label without changing its generated class id or CSS rules. */
    app.patch('/api/classes/:classId', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const plan = await getOrCreatePlan(session.storeHash);
            if (plan.tier === 'free') {
                throw createHttpError(403, 'Reusable store classes require a Starter plan or above.');
            }

            const classId = context.req.param('classId');
            if (!CLASS_ID_PATTERN.test(classId)) throw createHttpError(400, 'Invalid class id.');

            const body = await context.req.json() as { label?: unknown };
            const label = normalizeLabel(body.label);
            if (!label) throw createHttpError(400, 'label is required');

            const existing = await readStoreClasses(session.storeHash);
            const target = existing.find((item) => item.id === classId);
            if (!target) throw createHttpError(404, 'Class not found');

            const updated: StoreClassRecord = {
                ...target,
                label,
                updatedAt: new Date().toISOString(),
            };
            await writeStoreClasses(
                session.storeHash,
                existing.map((item) => item.id === classId ? updated : item),
            );

            return jsonResponse(updated);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Deletes one class from the store-level library. Existing project usage is not modified. */
    app.delete('/api/classes/:classId', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const plan = await getOrCreatePlan(session.storeHash);
            if (plan.tier === 'free') {
                throw createHttpError(403, 'Reusable store classes require a Starter plan or above.');
            }

            const classId = context.req.param('classId');
            if (!CLASS_ID_PATTERN.test(classId)) throw createHttpError(400, 'Invalid class id.');

            const existing = await readStoreClasses(session.storeHash);
            const next = existing.filter((item) => item.id !== classId);
            if (next.length === existing.length) throw createHttpError(404, 'Class not found');
            await writeStoreClasses(session.storeHash, next);

            return new Response(null, { status: 204 });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
