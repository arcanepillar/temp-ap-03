/**
 * @module server/app
 * Hono application factory for Canvas.
 *
 * Serves the React SPA from the Vite client dist directory and wires up all
 * API route groups. Static assets (hashed by Vite) are served with immutable
 * cache headers; all other requests fall back to index.html for client-side
 * routing. API 404s are JSON, not HTML.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Hono, type Context } from 'hono';
import { LAUNCH_REQUIRED_PATH, hasTrustedAppOrigin, shouldRedirectToLaunchRequired } from '@arcane/embed/core';
import { registerBillingRoutes } from './routes/billing-routes';
import { registerCatalogRoutes } from './routes/catalog-routes';
import { registerCustomBlocksRoutes } from './routes/custom-blocks-routes';
import { registerMediaRoutes } from './routes/media-routes';
import { registerNativeApiRoutes } from './routes/native-api-routes';
import { registerPagesRoutes } from './routes/pages-routes';
import { registerProjectRoutes } from './routes/project-routes';
import { registerSettingsRoutes } from './routes/settings-routes';
import { registerStoreClassesRoutes } from './routes/store-classes-routes';
import { registerWebhookRoutes } from './routes/webhook-routes';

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

const MUTATING_METHODS = new Set(['DELETE', 'PATCH', 'POST', 'PUT']);

/** Returns true when a mutating API route is intentionally called by BC/server-to-server code. */
function isOriginCheckExempt(pathname: string): boolean {
    return pathname.startsWith('/api/webhooks/')
        || pathname === '/api/billing/webhook'
        || pathname.startsWith('/api/billing/checkout-page/');
}

/**
 * Resolves a request path to an absolute file path under the static root.
 * Returns null if the resolved path escapes the root (path traversal guard).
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

/** Reads and serves a static file from the Vite client dist directory. */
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
                // Vite fingerprints /assets/* files — safe to cache forever.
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
 * Renders the SPA shell (index.html) with an inline config script injected
 * before </head>. Falls back to a minimal HTML string when the dist file is
 * absent (e.g. during server-only dev).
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

/** Creates and configures the Hono application instance. */
export function createApp({
    appSlug = 'canvas',
    clientDistDir = path.resolve(process.cwd(), 'dist/client'),
}: CreateAppOptions = {}) {
    const app = new Hono();

    app.use('/api/*', async (context, next) => {
        if (
            MUTATING_METHODS.has(context.req.method)
            && !isOriginCheckExempt(context.req.path)
            && !hasTrustedAppOrigin(context.req.raw)
        ) {
            return context.json({ message: 'Forbidden' }, 403);
        }

        return next();
    });

    registerNativeApiRoutes(app);
    registerBillingRoutes(app);
    registerPagesRoutes(app);
    registerProjectRoutes(app);
    registerCatalogRoutes(app);
    registerCustomBlocksRoutes(app);
    registerStoreClassesRoutes(app);
    registerMediaRoutes(app);
    registerSettingsRoutes(app);
    registerWebhookRoutes(app);

    // Non-API routes: enforce embed origin check, then serve the SPA.
    app.use('*', async (context, next) => {
        if (context.req.path.startsWith('/api/')) {
            return next();
        }

        // BC iframe gating — redirects to the "launch required" page when the
        // request originates outside the BigCommerce control panel frame.
        if (shouldRedirectToLaunchRequired(context.req.raw)) {
            return context.redirect(LAUNCH_REQUIRED_PATH, 302);
        }

        return next();
    });

    // Vite-fingerprinted static assets.
    app.get('/assets/*', (context) => serveFile(context, clientDistDir, context.req.path));
    app.get('/favicon.ico', (context) => serveFile(context, clientDistDir, context.req.path));

    // Catch-all: API 404 returns JSON; everything else serves the SPA shell.
    app.get('*', (context) => {
        if (context.req.path.startsWith('/api/')) {
            return context.json({ message: 'Not Found' }, 404);
        }

        return serveIndex(context, clientDistDir, appSlug);
    });

    return app;
}
