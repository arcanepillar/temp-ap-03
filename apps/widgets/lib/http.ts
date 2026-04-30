import { NextResponse } from 'next/server';

type ErrorWithStatus = {
    response?: { status?: number };
    status?: number;
};

/**
 * Creates an error object that route handlers can throw and later serialize through
 * `errorResponse()` without losing the intended HTTP status.
 */
export const createHttpError = (status: number, message?: string) =>
    Object.assign(new Error(message), { status });

/**
 * Parses route/query values that must be positive integers so handlers fail with a
 * consistent 400 before invalid data reaches Prisma or upstream APIs.
 */
export const parsePositiveInteger = (
    value: string | number | null | undefined,
    field: string,
) => {
    const parsed =
        typeof value === 'number'
            ? value
            : typeof value === 'string' && value.trim() !== ''
              ? Number(value)
              : Number.NaN;

    if (!Number.isInteger(parsed) || parsed < 1) {
        throw createHttpError(400, `${field} must be a positive integer.`);
    }

    return parsed;
};

const getErrorStatus = (error: unknown, fallbackStatus = 500) => {
    if (!error || typeof error !== 'object') {
        return fallbackStatus;
    }

    const candidate = error as ErrorWithStatus;
    return candidate.response?.status ?? candidate.status ?? fallbackStatus;
};

const getFallbackMessage = (status: number) => {
    switch (status) {
        case 400: return 'Bad Request';
        case 401: return 'Unauthorized';
        case 403: return 'Forbidden';
        case 404: return 'Not Found';
        case 405: return 'Method Not Allowed';
        case 429: return 'Too Many Requests';
        default:  return 'Internal Server Error';
    }
};

const getErrorMessage = (error: unknown, status: number): string => {
    // Never expose internals for server errors
    if (status >= 500) {
        return getFallbackMessage(status);
    }
    // For client errors, surface the actual message (safe: either from our
    // createHttpError calls or from BigCommerce's API validation responses)
    if (error && typeof error === 'object' && 'message' in error &&
        typeof (error as { message: unknown }).message === 'string') {
        return (error as { message: string }).message;
    }
    return getFallbackMessage(status);
};

/**
 * Normalizes thrown errors into the API shape expected by the client hooks while
 * preventing 5xx internals from leaking to the browser.
 */
export const errorResponse = (error: unknown, fallbackStatus = 500) => {
    const status = getErrorStatus(error, fallbackStatus);

    console.error(error);

    return NextResponse.json(
        { message: getErrorMessage(error, status) },
        { status }
    );
};

/** Alias used by newer route handlers. */
export const handleApiError = errorResponse;
