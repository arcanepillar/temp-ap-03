import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@/src/server/app';

const UI_PATHS = [
    '/',
    '/billing',
    '/placements',
    '/placements/new',
    '/widgets',
    '/widgets/new-template',
    '/widgets/templates/123/edit',
    '/admin',
    '/admin/widget-templates',
    '/admin/widget-templates/new',
    '/admin/widget-templates/123',
    '/admin/widget-templates/123/edit',
    '/launch-required',
];

describe('widgets Hono SPA shell', () => {
    let clientDistDir: string;

    beforeEach(async () => {
        clientDistDir = await mkdtemp(path.join(os.tmpdir(), 'widgets-spa-'));
        await mkdir(path.join(clientDistDir, 'assets'), { recursive: true });
        await writeFile(
            path.join(clientDistDir, 'index.html'),
            [
                '<!doctype html>',
                '<html lang="en">',
                '<head><title>Widgets Test Shell</title></head>',
                '<body><div id="root"></div><script type="module" src="/assets/index-test.js"></script></body>',
                '</html>',
            ].join(''),
        );
        await writeFile(path.join(clientDistDir, 'assets/index-test.js'), 'console.log("widgets");');
        vi.stubEnv('LOGIN_URL', 'https://login.bigcommerce.com');
    });

    afterEach(async () => {
        vi.unstubAllEnvs();
        await rm(clientDistDir, { force: true, recursive: true });
    });

    it.each(UI_PATHS)('serves the Vite shell for %s', async (route) => {
        const app = createApp({ appSlug: 'widgets', clientDistDir });
        const response = await app.request(route);
        const html = await response.text();

        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toContain('text/html');
        expect(html).toContain('<div id="root"></div>');
        expect(html).toContain('/assets/index-test.js');
        expect(html).toContain('window.__ARCANE_APP_CONFIG__');
        expect(html).toContain('https://login.bigcommerce.com');
    });

    it('serves Vite assets with immutable caching', async () => {
        const app = createApp({ appSlug: 'widgets', clientDistDir });
        const response = await app.request('/assets/index-test.js');

        await expect(response.text()).resolves.toBe('console.log("widgets");');
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
        expect(response.headers.get('content-type')).toContain('text/javascript');
    });

    it('keeps missing API routes as JSON 404s instead of serving the SPA shell', async () => {
        const app = createApp({ appSlug: 'widgets', clientDistDir });
        const response = await app.request('/api/not-real');

        await expect(response.json()).resolves.toEqual({ message: 'Not Found' });
        expect(response.status).toBe(404);
        expect(response.headers.get('content-type')).toContain('application/json');
    });
});
