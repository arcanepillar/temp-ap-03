import './load-env';
import { serve } from '@hono/node-server';
import { initErrorReporter } from '@arcane/error-reporter/node';
import { createApp } from './app';

if (process.env.SENTRY_DSN) {
    initErrorReporter({
        dsn: process.env.SENTRY_DSN,
        environment: process.env.SENTRY_ENVIRONMENT ?? 'development',
        release: process.env.SENTRY_RELEASE ?? 'unknown',
        tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.05 : 1.0,
    });
}

const port = Number(process.env.PORT ?? 3020);
const app = createApp({ appSlug: 'duplicator' });

const server = serve(
    {
        fetch: app.fetch,
        port,
    },
    (info) => {
        console.log(`Duplicator Hono server listening on http://localhost:${info.port}`);
    },
);

process.on('SIGTERM', () => {
    server.close();
    process.exit(0);
});
