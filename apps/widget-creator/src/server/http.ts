/**
 * @module server/http
 *
 * Hono-aware response factory helpers. Wraps the Fetch API `Response` constructor
 * with typed helpers so route handlers can return well-formed JSON and redirect
 * responses without assembling headers manually.
 *
 * `errorResponse` is the centralized error handler for all API routes — it logs,
 * captures to the error reporter, and maps thrown errors to appropriate HTTP status
 * codes using the shared `getErrorStatus`/`getErrorMessage` utilities.
 */
import type { Context } from 'hono';
import { captureError } from '@arcane/error-reporter/node';
import { logger } from '@/lib/logger';
import { getErrorMessage, getErrorStatus } from '@/lib/http-core';

export { createHttpError, parsePositiveInteger } from '@/lib/http-core';

/** Returns a JSON response with the correct content-type header. Status defaults to 200. */
export const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' },
        status,
    });

/** Returns a redirect response to the given URL. Status defaults to 302 (Found). */
export const redirectResponse = (url: URL, status = 302) =>
    new Response(null, {
        headers: { location: url.toString() },
        status,
    });

/**
 * Logs the error, captures it to the error reporter, and returns a JSON error response.
 * `fallbackStatus` is used when the error has no explicit HTTP status (e.g. unexpected
 * exceptions from prisma or BC API). Named errors like HttpError carry their own status.
 */
export const errorResponse = (context: Context, error: unknown, fallbackStatus = 500) => {
    const status = getErrorStatus(error, fallbackStatus);
    const errorContext = error instanceof Error
        ? { errorName: error.name, stack: error.stack }
        : {};

    logger.error(errorContext, error instanceof Error ? error.message : String(error));
    captureError(error);

    return jsonResponse({ message: getErrorMessage(error, status) }, status);
};
