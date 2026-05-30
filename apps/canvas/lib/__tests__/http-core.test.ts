import { describe, it, expect } from 'vitest';
import {
    createHttpError,
    parsePositiveInteger,
    getErrorStatus,
    getErrorMessage,
} from '../http-core';

describe('createHttpError', () => {
    it('returns an Error instance', () => {
        expect(createHttpError(400, 'Bad input')).toBeInstanceOf(Error);
    });

    it('attaches the status code to the error', () => {
        const err = createHttpError(403, 'Forbidden');
        expect((err as Error & { status: number }).status).toBe(403);
    });

    it('sets the message correctly', () => {
        expect(createHttpError(422, 'Unprocessable').message).toBe('Unprocessable');
    });

    it('works without a message', () => {
        const err = createHttpError(500);
        expect(err).toBeInstanceOf(Error);
        expect((err as Error & { status: number }).status).toBe(500);
    });
});

describe('parsePositiveInteger', () => {
    it('parses a valid positive integer string', () => {
        expect(parsePositiveInteger('42', 'pageId')).toBe(42);
    });

    it('parses a number value directly', () => {
        expect(parsePositiveInteger(7, 'channelId')).toBe(7);
    });

    it('throws 400 for zero', () => {
        expect(() => parsePositiveInteger('0', 'pageId')).toThrow();
        expect(() => parsePositiveInteger('0', 'pageId')).toThrowError(/400|positive/i);
    });

    it('throws 400 for negative numbers', () => {
        expect(() => parsePositiveInteger('-1', 'pageId')).toThrow();
    });

    it('throws 400 for a non-numeric string', () => {
        expect(() => parsePositiveInteger('abc', 'pageId')).toThrow();
    });

    it('throws 400 for an empty string', () => {
        expect(() => parsePositiveInteger('', 'pageId')).toThrow();
    });

    it('throws 400 for null', () => {
        expect(() => parsePositiveInteger(null, 'pageId')).toThrow();
    });

    it('throws 400 for undefined', () => {
        expect(() => parsePositiveInteger(undefined, 'pageId')).toThrow();
    });

    it('throws 400 for a float string', () => {
        expect(() => parsePositiveInteger('1.5', 'pageId')).toThrow();
    });

    it('includes the field name in the error message', () => {
        let message = '';
        try {
            parsePositiveInteger('abc', 'channelId');
        } catch (err) {
            message = (err as Error).message;
        }
        expect(message).toContain('channelId');
    });

    it('attaches status 400 to the thrown error', () => {
        let status = 0;
        try {
            parsePositiveInteger('bad', 'x');
        } catch (err) {
            status = (err as Error & { status: number }).status;
        }
        expect(status).toBe(400);
    });
});

describe('getErrorStatus', () => {
    it('returns the error status property when present', () => {
        const err = Object.assign(new Error(), { status: 422 });
        expect(getErrorStatus(err)).toBe(422);
    });

    it('returns the nested response.status when present', () => {
        const err = { response: { status: 404 } };
        expect(getErrorStatus(err)).toBe(404);
    });

    it('prefers response.status over top-level status', () => {
        const err = { status: 500, response: { status: 404 } };
        expect(getErrorStatus(err)).toBe(404);
    });

    it('returns the fallback status when neither is present', () => {
        expect(getErrorStatus(new Error('oops'))).toBe(500);
    });

    it('returns a custom fallback when provided', () => {
        expect(getErrorStatus(new Error(), 503)).toBe(503);
    });

    it('returns fallback for null', () => {
        expect(getErrorStatus(null)).toBe(500);
    });

    it('returns fallback for a primitive', () => {
        expect(getErrorStatus('string error')).toBe(500);
    });
});

describe('getErrorMessage', () => {
    it('returns the error message for 4xx errors', () => {
        const err = new Error('Invalid channel');
        expect(getErrorMessage(err, 400)).toBe('Invalid channel');
    });

    it('returns a generic message for 5xx errors (never leaks internals)', () => {
        const err = new Error('DB connection failed: password=secret123');
        expect(getErrorMessage(err, 500)).toBe('Internal Server Error');
        expect(getErrorMessage(err, 500)).not.toContain('password');
    });

    it('returns a generic message for 503', () => {
        expect(getErrorMessage(new Error('overloaded'), 503)).toBe('Internal Server Error');
    });

    it('returns fallback message for 404 when error has no message', () => {
        expect(getErrorMessage({}, 404)).toBe('Not Found');
    });

    it('returns fallback message for 401 when error has no message text', () => {
        // new Error() has message='', which is a string — so we pass null to test the fallback path
        expect(getErrorMessage(null, 401)).toBe('Unauthorized');
    });

    it('returns fallback message for 403 when error has no message text', () => {
        expect(getErrorMessage(null, 403)).toBe('Forbidden');
    });

    it('returns fallback for 429 when error has no message text', () => {
        expect(getErrorMessage(null, 429)).toBe('Too Many Requests');
    });

    it('returns empty string for new Error() with no message on 4xx (message is a string)', () => {
        // new Error() has .message = '' which is still a valid string — function returns it as-is
        expect(getErrorMessage(new Error(), 400)).toBe('');
    });

    it('handles non-Error objects with a message property for 4xx', () => {
        expect(getErrorMessage({ message: 'custom msg' }, 422)).toBe('custom msg');
    });
});
