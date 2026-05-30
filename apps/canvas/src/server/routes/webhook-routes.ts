/**
 * @module server/routes/webhook-routes
 * BigCommerce store event webhook receiver for Canvas.
 *
 * Routes:
 *   POST /api/webhooks/product-updated — receives store/product/updated events
 *
 * BC webhooks are signed with HMAC-SHA256 using the app CLIENT_SECRET.
 * The signature is in the `X-Webhook-Signature` header as `sha256=<hex>`.
 * We verify it before touching the DB to prevent spoofed stale-flag attacks.
 *
 * On a valid product.updated event, all published PageProjects for the store
 * are flagged with `productDataStaleAt`. The editor toolbar reads this field
 * and shows a "Product data may be outdated — Refresh" warning to the merchant.
 *
 * Registration:
 * The webhook must be registered in BC once per store install using:
 *   POST https://api.bigcommerce.com/stores/{hash}/v2/hooks
 *   { scope: "store/product/updated", destination: "<APP_URL>/api/webhooks/product-updated", is_active: true }
 *
 * For V1, registration is manual (or triggered on install). V2 can automate it
 * via the load/install flow.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Hono } from 'hono';
import { markPageProjectsStale } from '@/lib/db';

/** BC webhook payload shape for store/product/updated. */
interface ProductUpdatedPayload {
    store_id?: string;
    producer?: string;   // "stores/{storeHash}"
    scope?: string;
    data?: { type?: string; id?: number };
}

/**
 * Verifies the BC HMAC-SHA256 webhook signature.
 * BC sends `X-Webhook-Signature: sha256=<hex>` computed over the raw body
 * with the app CLIENT_SECRET as the key.
 *
 * Exported for unit testing — not part of the public route API.
 */
export function verifyWebhookSignature(
    rawBody: string,
    signatureHeader: string | null,
    clientSecret: string | undefined = process.env.CLIENT_SECRET,
): boolean {
    if (!clientSecret || !signatureHeader) return false;

    const [algo, receivedHex] = signatureHeader.split('=');
    if (algo !== 'sha256' || !receivedHex) return false;

    const expected = createHmac('sha256', clientSecret)
        .update(rawBody, 'utf8')
        .digest('hex');

    // Timing-safe comparison prevents timing oracle attacks.
    const expectedBuf = Buffer.from(expected, 'hex');
    const receivedBuf = Buffer.from(receivedHex, 'hex');
    if (expectedBuf.length !== receivedBuf.length) return false;

    return timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Extracts the storeHash from the BC `producer` field: "stores/{storeHash}".
 * Exported for unit testing — not part of the public route API.
 */
export function extractStoreHash(producer: string | undefined): string | null {
    if (!producer) return null;
    const match = /^stores\/([^/]+)$/.exec(producer);
    return match?.[1] ?? null;
}

export function registerWebhookRoutes(app: Hono) {
    /**
     * Receives store/product/updated BC webhooks and flags all published pages
     * for the store as having potentially stale product data.
     *
     * Returns 200 immediately to satisfy BC's 10-second ack timeout, then marks
     * pages stale. BC retries on non-2xx — always return 200.
     */
    app.post('/api/webhooks/product-updated', async (context) => {
        try {
            const rawBody = await context.req.text();
            const signature = context.req.header('X-Webhook-Signature') ?? null;

            if (!verifyWebhookSignature(rawBody, signature)) {
                // Return 200 even on bad signature — BC would retry indefinitely on 4xx.
                // Log the rejection but don't expose details to the caller.
                console.warn('[webhook] product-updated: invalid signature, ignoring');
                return context.json({ ok: false }, 200);
            }

            const payload = JSON.parse(rawBody) as ProductUpdatedPayload;
            const storeHash = extractStoreHash(payload.producer);

            if (!storeHash) {
                console.warn('[webhook] product-updated: missing or malformed producer field');
                return context.json({ ok: false }, 200);
            }

            // Fire-and-forget — the DB update is fast but we don't block the response.
            void markPageProjectsStale(storeHash).catch((err) => {
                console.error('[webhook] product-updated: failed to mark pages stale', err);
            });

            return context.json({ ok: true }, 200);
        } catch (err) {
            // Never let a webhook handler throw — BC would retry.
            console.error('[webhook] product-updated: unexpected error', err);
            return context.json({ ok: false }, 200);
        }
    });
}
