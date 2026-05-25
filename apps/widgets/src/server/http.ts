import type { Context } from 'hono';
import { captureError } from '@arcane/error-reporter/node';
import { logger } from '@/lib/logger';
import { getErrorMessage, getErrorStatus } from '@/lib/http-core';

export { createHttpError, parsePositiveInteger } from '@/lib/http-core';

export const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' },
        status,
    });

export const redirectResponse = (url: URL, status = 302) =>
    new Response(null, {
        headers: { location: url.toString() },
        status,
    });

export const errorResponse = (context: Context, error: unknown, fallbackStatus = 500) => {
    const status = getErrorStatus(error, fallbackStatus);
    const errorContext = error instanceof Error
        ? { errorName: error.name, stack: error.stack }
        : {};

    logger.error(errorContext, error instanceof Error ? error.message : String(error));
    captureError(error);

    return jsonResponse({ message: getErrorMessage(error, status) }, status);
};
