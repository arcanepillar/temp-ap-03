/**
 * @module server/app
 *
 * Hono application factory for Widget Creator. Registers all route groups, serves the
 * Vite-built SPA client from `dist/client`, and injects server-side config into the
 * HTML shell before it reaches the browser.
 *
 * Static asset serving:
 * - `/assets/*` — Vite-hashed bundles served with long-lived immutable Cache-Control headers.
 * - `favicon.ico` — served from the client dist folder.
 * - All other non-API paths — SPA index.html with injected `window.__ARCANE_APP_CONFIG__`.
 *
 * BC embed security:
 * - `shouldRedirectToLaunchRequired` intercepts direct (non-iframe) browser visits and
 *   redirects to `/launch-required` so session cookie setup is not attempted outside BC embed.
 *   API routes bypass this guard since they handle their own auth.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Hono, type Context } from 'hono';
import { LAUNCH_REQUIRED_PATH, shouldRedirectToLaunchRequired } from '@arcane/embed/core';
import { registerBigCommerceContentRoutes } from './bigcommerce-content-routes';
import { registerBillingRoutes } from './billing-routes';
import { registerInternalRoutes } from './internal-routes';
import { registerNativeApiRoutes } from './native-api-routes';
import { registerWidgetsPlacementRoutes } from './widgets-placement-routes';
import { registerWidgetsTemplateRoutes } from './widgets-template-routes';

type CreateAppOptions = {
    appSlug?: string;
    clientDistDir?: string;
};

const contentTypes = new Map<string, string>([
    ['.css', 'text/css; charset=utf-8'],
    ['.html', 'text/html; charset=utf-8'],
    ['.ico', 'image/x-icon'],
    ['.js', 'text/javascript; charset=utf-8'],
    ['.json', 'application/json; charset=utf-8'],
    ['.png', 'image/png'],
    ['.svg', 'image/svg+xml'],
    ['.webp', 'image/webp'],
]);

/**
 * Resolves a URL path to an absolute filesystem path within the static root.
 * Returns null for path-traversal attempts (e.g. `/../`) to prevent directory escape.
 * URL-decoding happens before the traversal check so encoded sequences are also caught.
 */
const resolveStaticPath = (root: string, requestPath: string) => {
    const relative = decodeURIComponent(requestPath).replace(/^\/+/, '');
    const filePath = path.resolve(root, relative);
    const normalizedRoot = path.resolve(root);

    if (filePath !== normalizedRoot && !filePath.startsWith(`${normalizedRoot}${path.sep}`)) {
        return null;
    }

    return filePath;
};

/**
 * Reads and returns a static file from the client dist directory. Vite-hashed assets
 * (`/assets/*`) get `immutable` cache headers since their URLs change on every build.
 * Other static files (favicon) are served with `no-cache` to pick up deploys immediately.
 */
async function serveFile(context: Context, root: string, requestPath: string) {
    const filePath = resolveStaticPath(root, requestPath);

    if (!filePath) {
        return context.notFound();
    }

    try {
        const body = await readFile(filePath);
        const contentType = contentTypes.get(path.extname(filePath)) ?? 'application/octet-stream';
        return new Response(body, {
            headers: {
                'cache-control': requestPath.startsWith('/assets/')
                    ? 'public, max-age=31536000, immutable'
                    : 'no-cache',
                'content-type': contentType,
            },
        });
    } catch {
        return context.notFound();
    }
}

/**
 * Returns the SPA index.html with a server-rendered config script injected before `</head>`.
 * `window.__ARCANE_APP_CONFIG__` carries the BC login URL so the client-side login link
 * always resolves to the correct merchant control panel without a client API call.
 * Falls back to a minimal HTML response when the dist file is missing (e.g. during dev
 * before a build has run).
 */
async function serveIndex(context: Context, clientDistDir: string, appSlug: string) {
    try {
        const html = await readFile(path.join(clientDistDir, 'index.html'), 'utf8');
        const configScript = `<script>window.__ARCANE_APP_CONFIG__=${JSON.stringify({
            loginUrl: process.env.LOGIN_URL ?? null,
        })}</script>`;
        return context.html(html.replace('</head>', `${configScript}</head>`));
    } catch {
        return context.html(`<!doctype html><title>${appSlug}</title><p>${appSlug} Hono server is running.</p>`);
    }
}

/**
 * Creates and configures the Hono application. Routes are registered in order:
 * 1. API route groups (native, billing, BC content, widget templates, placements, internal)
 * 2. Embed guard middleware (redirects non-iframe browser visits to `/launch-required`)
 * 3. Static asset handlers
 * 4. SPA catch-all (serves index.html for all non-API paths)
 *
 * `clientDistDir` is overridable for tests that mock the static file layer.
 */
export function createApp({
    appSlug = 'widget-creator',
    clientDistDir = path.resolve(process.cwd(), 'dist/client'),
}: CreateAppOptions = {}) {
    const app = new Hono();

    registerNativeApiRoutes(app);
    registerBillingRoutes(app);
    registerBigCommerceContentRoutes(app);
    registerWidgetsTemplateRoutes(app);
    registerWidgetsPlacementRoutes(app);
    registerInternalRoutes(app);

    app.use('*', async (context, next) => {
        if (context.req.path.startsWith('/api/')) {
            return next();
        }

        if (shouldRedirectToLaunchRequired(context.req.raw)) {
            return context.redirect(LAUNCH_REQUIRED_PATH, 302);
        }

        return next();
    });

    app.get('/assets/*', (context) => serveFile(context, clientDistDir, context.req.path));
    app.get('/favicon.ico', (context) => serveFile(context, clientDistDir, context.req.path));

    app.get('*', (context) => {
        if (context.req.path.startsWith('/api/')) {
            return context.json({ message: 'Not Found' }, 404);
        }

        return serveIndex(context, clientDistDir, appSlug);
    });

    return app;
}
