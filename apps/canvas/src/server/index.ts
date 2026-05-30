/**
 * @module server/index
 * Canvas Hono server entry point.
 *
 * Loads env, initialises Sentry error reporting (when SENTRY_DSN is set),
 * starts the HTTP server, and registers a SIGTERM handler for Railway's
 * graceful shutdown signal (gives in-flight requests time to drain).
 */
import './load-env';
import { serve } from '@hono/node-server';
import { initErrorReporter } from '@arcane/error-reporter/node';
import { createApp } from './app';

if (process.env.SENTRY_DSN) {
    initErrorReporter({
        dsn: process.env.SENTRY_DSN,
        environment: process.env.SENTRY_ENVIRONMENT ?? 'development',
        release: process.env.SENTRY_RELEASE ?? 'unknown',
        // Low sample rate in production to avoid Sentry quota burn.
        tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.05 : 1.0,
    });
}

const port = Number(process.env.PORT ?? 3040);
const app = createApp({ appSlug: 'canvas' });

const server = serve(
    {
        fetch: app.fetch,
        port,
    },
    (info) => {
        console.log(`Canvas Hono server listening on http://localhost:${info.port}`);
    },
);

// Railway sends SIGTERM before killing the container — close the server so
// existing connections drain rather than being hard-killed.
process.on('SIGTERM', () => {
    server.close();
    process.exit(0);
});
