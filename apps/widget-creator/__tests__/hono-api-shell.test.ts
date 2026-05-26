import { describe, expect, it } from 'vitest';
import { createApp } from '@/src/server/app';

describe('widget creator Hono API shell', () => {
    it('serves the native health route through Hono', async () => {
        const app = createApp({ appSlug: 'widget-creator' });
        const response = await app.request('/api/health');

        await expect(response.json()).resolves.toEqual({ status: 'ok' });
        expect(response.status).toBe(200);
    });

    it('returns JSON 404s for missing API routes', async () => {
        const app = createApp({ appSlug: 'widget-creator' });
        const response = await app.request('/api/not-real');

        await expect(response.json()).resolves.toEqual({ message: 'Not Found' });
        expect(response.status).toBe(404);
    });

    it('serves native logout origin protection without loading auth state', async () => {
        const app = createApp({ appSlug: 'widget-creator' });
        const response = await app.request('/api/logout', { method: 'POST' });

        await expect(response.json()).resolves.toEqual({ message: 'Forbidden' });
        expect(response.status).toBe(403);
    });

    it('serves native billing webhook validation before auth verification', async () => {
        const app = createApp({ appSlug: 'widget-creator' });
        const response = await app.request('/api/billing/webhook', {
            body: JSON.stringify({}),
            headers: { 'content-type': 'application/json' },
            method: 'POST',
        });

        await expect(response.json()).resolves.toEqual({ message: 'signed_payload_jwt is required.' });
        expect(response.status).toBe(400);
    });
});
