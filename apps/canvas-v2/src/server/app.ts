/**
 * @module server/app
 * Hono application factory for Canvas V2. Mirrors the Duplicator-style
 * Hono/Vite runtime while keeping the new app independent from `apps/canvas`.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Hono, type Context } from 'hono';
import { LAUNCH_REQUIRED_PATH, hasTrustedAppOrigin, shouldRedirectToLaunchRequired } from '@arcane/embed/core';
import { registerAuthRoutes } from './routes/auth-routes';
import { registerBillingRoutes } from './routes/billing-routes';
import { registerTargetRoutes } from './routes/target-routes';

type CreateAppOptions = {
  appSlug?: string;
  clientDistDir?: string;
};

type ErrorWithStatus = Error & { status?: number; statusCode?: number };

const contentTypes = new Map<string, string>([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
]);

const MUTATING_METHODS = new Set(['DELETE', 'PATCH', 'POST', 'PUT']);
const SERVER_TO_SERVER_API_PATHS = new Set(['/api/billing/webhook']);

/** Serves one Vite static file with immutable caching for fingerprinted assets. */
async function serveFile(context: Context, root: string, requestPath: string) {
  const relative = decodeURIComponent(requestPath).replace(/^\/+/, '');
  const filePath = path.resolve(root, relative);
  const normalizedRoot = path.resolve(root);
  if (filePath !== normalizedRoot && !filePath.startsWith(`${normalizedRoot}${path.sep}`)) return context.notFound();

  try {
    const body = await readFile(filePath);
    return new Response(body, {
      headers: {
        'cache-control': requestPath.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        'content-type': contentTypes.get(path.extname(filePath)) ?? 'application/octet-stream',
      },
    });
  } catch {
    return context.notFound();
  }
}

/** Serves the SPA shell with a minimal runtime config object. */
async function serveIndex(context: Context, clientDistDir: string, appSlug: string) {
  try {
    const html = await readFile(path.join(clientDistDir, 'index.html'), 'utf8');
    const configScript = `<script>window.__ARCANE_APP_CONFIG__=${JSON.stringify({ appSlug, loginUrl: process.env.LOGIN_URL ?? null })}</script>`;
    return context.html(html.replace('</head>', `${configScript}</head>`));
  } catch {
    return context.html(`<!doctype html><title>${appSlug}</title><p>${appSlug} Hono server is running.</p>`);
  }
}

/** Creates the Canvas V2 Hono app. */
export function createApp({ appSlug = 'canvas-v2', clientDistDir = path.resolve(process.cwd(), 'dist/client') }: CreateAppOptions = {}) {
  const app = new Hono();

  app.onError((error) => {
    const rawStatus = typeof (error as ErrorWithStatus).status === 'number'
      ? (error as ErrorWithStatus).status
      : typeof (error as ErrorWithStatus).statusCode === 'number'
        ? (error as ErrorWithStatus).statusCode
        : undefined;
    const status = rawStatus ?? 500;

    return new Response(JSON.stringify({
      message: status >= 500 ? 'Internal Server Error' : error.message,
    }), {
      headers: { 'content-type': 'application/json; charset=utf-8' },
      status,
    });
  });

  app.use('/api/*', async (context, next) => {
    if (
      MUTATING_METHODS.has(context.req.method)
      && !SERVER_TO_SERVER_API_PATHS.has(context.req.path)
      && !hasTrustedAppOrigin(context.req.raw)
    ) {
      return context.json({ message: 'Forbidden' }, 403);
    }
    return next();
  });

  registerAuthRoutes(app);
  registerBillingRoutes(app);
  registerTargetRoutes(app);

  app.use('*', async (context, next) => {
    if (!context.req.path.startsWith('/api/') && shouldRedirectToLaunchRequired(context.req.raw)) {
      return context.redirect(LAUNCH_REQUIRED_PATH, 302);
    }
    return next();
  });

  app.get('/assets/*', (context) => serveFile(context, clientDistDir, context.req.path));
  app.get('/favicon.ico', (context) => serveFile(context, clientDistDir, context.req.path));
  app.get('*', (context) => context.req.path.startsWith('/api/')
    ? context.json({ message: 'Not Found' }, 404)
    : serveIndex(context, clientDistDir, appSlug));

  return app;
}
