/**
 * Tests for the webhook signature verification and store hash extraction
 * utilities used by the product-updated webhook handler.
 *
 * These are pure crypto/string functions with no I/O — no mocks needed.
 * The functions are exported from webhook-routes.ts solely for testability.
 *
 * webhook-routes.ts imports db.ts → prisma.ts which throws on missing DATABASE_URL.
 * We mock db.ts at the module level so the Prisma client is never instantiated.
 */
import { createHmac } from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';

// Mock db before importing webhook-routes so prisma.ts is never evaluated.
vi.mock('@/lib/db', () => ({
    markPageProjectsStale: vi.fn().mockResolvedValue(undefined),
}));

import {
    verifyWebhookSignature,
    extractStoreHash,
} from '../../src/server/routes/webhook-routes';

const TEST_SECRET = 'test-client-secret-abc123';

/** Builds a valid BC-style HMAC-SHA256 signature header for a body. */
function sign(body: string, secret = TEST_SECRET): string {
    const hex = createHmac('sha256', secret).update(body, 'utf8').digest('hex');
    return `sha256=${hex}`;
}

describe('verifyWebhookSignature', () => {
    it('returns true for a valid signature', () => {
        const body = JSON.stringify({ producer: 'stores/abc123', scope: 'store/product/updated' });
        expect(verifyWebhookSignature(body, sign(body), TEST_SECRET)).toBe(true);
    });

    it('returns false when the body has been tampered with', () => {
        const original = JSON.stringify({ producer: 'stores/abc123' });
        const tampered = JSON.stringify({ producer: 'stores/HACKER' });
        const sig = sign(original);
        expect(verifyWebhookSignature(tampered, sig, TEST_SECRET)).toBe(false);
    });

    it('returns false when the signature was signed with a different secret', () => {
        const body = '{"test":true}';
        const sig = sign(body, 'wrong-secret');
        expect(verifyWebhookSignature(body, sig, TEST_SECRET)).toBe(false);
    });

    it('returns false for a null signature header', () => {
        expect(verifyWebhookSignature('body', null, TEST_SECRET)).toBe(false);
    });

    it('returns false for an empty signature header', () => {
        expect(verifyWebhookSignature('body', '', TEST_SECRET)).toBe(false);
    });

    it('returns false when the algo prefix is missing', () => {
        // Header without "sha256=" prefix — just the raw hex
        const body = 'test';
        const hex = createHmac('sha256', TEST_SECRET).update(body).digest('hex');
        expect(verifyWebhookSignature(body, hex, TEST_SECRET)).toBe(false);
    });

    it('returns false when the algo is not sha256', () => {
        const body = 'test';
        const hex = createHmac('sha256', TEST_SECRET).update(body).digest('hex');
        expect(verifyWebhookSignature(body, `sha512=${hex}`, TEST_SECRET)).toBe(false);
    });

    it('returns false when no client secret is configured', () => {
        const body = 'test';
        const sig = sign(body);
        expect(verifyWebhookSignature(body, sig, undefined)).toBe(false);
    });

    it('returns false for an empty client secret', () => {
        const body = 'test';
        const sig = sign(body);
        expect(verifyWebhookSignature(body, sig, '')).toBe(false);
    });

    it('handles an empty body correctly', () => {
        const body = '';
        const sig = sign(body);
        expect(verifyWebhookSignature(body, sig, TEST_SECRET)).toBe(true);
    });

    it('handles a large JSON payload', () => {
        const body = JSON.stringify({ data: Array(1000).fill({ id: 1, name: 'product' }) });
        const sig = sign(body);
        expect(verifyWebhookSignature(body, sig, TEST_SECRET)).toBe(true);
    });

    it('is case-sensitive on the body (no normalisation)', () => {
        const body = 'Hello';
        const sig = sign(body);
        expect(verifyWebhookSignature('hello', sig, TEST_SECRET)).toBe(false);
    });
});

describe('extractStoreHash', () => {
    it('extracts the hash from a valid producer field', () => {
        expect(extractStoreHash('stores/abc123')).toBe('abc123');
    });

    it('extracts an alphanumeric hash', () => {
        expect(extractStoreHash('stores/xyz789def')).toBe('xyz789def');
    });

    it('returns null for undefined', () => {
        expect(extractStoreHash(undefined)).toBeNull();
    });

    it('returns null for an empty string', () => {
        expect(extractStoreHash('')).toBeNull();
    });

    it('returns null when the producer has no hash segment', () => {
        expect(extractStoreHash('stores/')).toBeNull();
    });

    it('returns null for a plain store hash without the stores/ prefix', () => {
        expect(extractStoreHash('abc123')).toBeNull();
    });

    it('returns null when there is a trailing slash after the hash', () => {
        // Strict regex — "stores/hash/extra" should not match
        expect(extractStoreHash('stores/abc123/extra')).toBeNull();
    });

    it('returns null for an unrelated string', () => {
        expect(extractStoreHash('channels/123')).toBeNull();
    });

    it('preserves hyphens and underscores in the hash', () => {
        expect(extractStoreHash('stores/my-store_hash')).toBe('my-store_hash');
    });
});
