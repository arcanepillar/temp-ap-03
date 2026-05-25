import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Hono, type Context } from 'hono';
import { LAUNCH_REQUIRED_PATH, shouldRedirectToLaunchRequired } from '@arcane/embed/core';
import { registerBigCommerceContentRoutes } from './bigcommerce-content-routes';
import { registerBillingRoutes } from './billing-routes';
import { registerInternalRoutes } from './internal-routes';
import { registerNativeApiRoutes } from './native-api-routes';
import { registerPageTemplateRoutes } from './page-template-routes';
import { registerWidgetsAdminRoutes } from './widgets-admin-routes';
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

const resolveStaticPath = (root: string, requestPath: string) => {
    const relative = decodeURIComponent(requestPath).replace(/^\/+/, '');
    const filePath = path.resolve(root, relative);
    const normalizedRoot = path.resolve(root);

    if (filePath !== normalizedRoot && !filePath.startsWith(`${normalizedRoot}${path.sep}`)) {
        return null;
    }

    return filePath;
};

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

export function createApp({
    appSlug = 'widgets',
    clientDistDir = path.resolve(process.cwd(), 'dist/client'),
}: CreateAppOptions = {}) {
    const app = new Hono();

    registerNativeApiRoutes(app);
    registerBillingRoutes(app);
    registerBigCommerceContentRoutes(app);
    registerWidgetsTemplateRoutes(app);
    registerWidgetsPlacementRoutes(app);
    registerPageTemplateRoutes(app);
    registerWidgetsAdminRoutes(app);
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
