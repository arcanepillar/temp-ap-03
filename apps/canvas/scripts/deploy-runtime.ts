/**
 * @module scripts/deploy-runtime
 * One-shot script to upload the Canvas shared runtime JS to Cloudflare R2.
 *
 * The runtime file lives at `stores/shared/runtime/ap-editor-v1.js` in R2 and
 * is served via the public Cloudflare CDN. All published Canvas pages reference
 * this URL in a `<script defer>` tag — updating the file in R2 takes effect for
 * every existing page with no re-publish required.
 *
 * Usage (from apps/canvas/):
 *   pnpm exec tsx scripts/deploy-runtime.ts
 *
 * Required env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY,
 *               R2_BUCKET_NAME, R2_PUBLIC_CDN_URL
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

// Load .env from the app root before reading any env vars.
config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../.env') });

const __dirname = dirname(fileURLToPath(import.meta.url));

const RUNTIME_R2_KEY = 'stores/shared/runtime/ap-editor-v1.js';

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value) throw new Error(`Missing required environment variable: ${name}`);
    return value;
}

async function deploy() {
    const accountId = requireEnv('R2_ACCOUNT_ID');
    const accessKeyId = requireEnv('R2_ACCESS_KEY_ID');
    const secretAccessKey = requireEnv('R2_SECRET_ACCESS_KEY');
    const bucketName = requireEnv('R2_BUCKET_NAME');
    const cdnUrl = process.env.R2_PUBLIC_CDN_URL ?? '';

    const runtimePath = resolve(__dirname, '../runtime/ap-editor-v1.js');
    const content = readFileSync(runtimePath, 'utf8');

    const s3 = new S3Client({
        region: 'auto',
        endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId, secretAccessKey },
    });

    console.log(`Uploading ${runtimePath} → r2://${bucketName}/${RUNTIME_R2_KEY}`);

    await s3.send(new PutObjectCommand({
        Bucket: bucketName,
        Key: RUNTIME_R2_KEY,
        Body: content,
        ContentType: 'application/javascript; charset=utf-8',
        // max-age=1 year; use ?v=... query string to bust cache after updates
        CacheControl: 'public, max-age=31536000, immutable',
    }));

    const publicUrl = cdnUrl ? `${cdnUrl}/${RUNTIME_R2_KEY}` : `(set R2_PUBLIC_CDN_URL to get URL)`;
    console.log(`Done. Public URL: ${publicUrl}`);
}

deploy().catch((err) => {
    console.error('Deploy failed:', err);
    process.exit(1);
});
