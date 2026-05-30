/**
 * @module lib/r2
 * Cloudflare R2 client and storage helpers for Canvas.
 *
 * Two access categories — see CLAUDE.md for the full model:
 *
 * PUBLIC (served via Cloudflare CDN):
 *   stores/{storeHash}/media/{uuid}-{filename}     — merchant images/logos
 *   stores/shared/runtime/ap-editor-v1.js          — shared runtime JS
 *
 * PRIVATE (presigned URLs only — never exposed via public CDN path):
 *   stores/{storeHash}/projects/{projectId}/rev_{n}.json  — editor state
 *
 * Tenant isolation is enforced at the key level: the session storeHash is
 * embedded in every key prefix. Server code must never accept a key from the
 * client directly — always construct the key from session-validated values.
 *
 * The S3-compatible R2 API is accessed via the AWS SDK v3 S3Client configured
 * with Cloudflare's endpoint. Presigned URLs are generated with `@aws-sdk/s3-request-presigner`.
 */
import {
    S3Client,
    PutObjectCommand,
    GetObjectCommand,
    DeleteObjectCommand,
    CopyObjectCommand,
    ListObjectsV2Command,
    HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/** Lazy-initialised S3 client for Cloudflare R2. */
let _client: S3Client | null = null;

function getClient(): S3Client {
    if (_client) return _client;

    const accountId = process.env.R2_ACCOUNT_ID;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

    if (!accountId || !accessKeyId || !secretAccessKey) {
        throw new Error(
            'R2 not configured: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY are required',
        );
    }

    _client = new S3Client({
        region: 'auto',
        endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId, secretAccessKey },
    });

    return _client;
}

function getBucket(): string {
    const bucket = process.env.R2_BUCKET_NAME;
    if (!bucket) throw new Error('R2_BUCKET_NAME is required');
    return bucket;
}

// ── Key builders ──────────────────────────────────────────────────────────────

/** R2 key for a project revision snapshot (private — presigned only). */
export function projectRevisionKey(
    storeHash: string,
    projectId: string,
    revision: number,
): string {
    return `stores/${storeHash}/projects/${projectId}/rev_${revision}.json`;
}

/** R2 key for a media upload (public CDN). */
export function mediaKey(storeHash: string, uuid: string, filename: string): string {
    return `stores/${storeHash}/media/${uuid}-${filename}`;
}

/** R2 CDN URL for a media key. Only use for public media — never for project JSON. */
export function mediaCdnUrl(key: string): string {
    const cdnBase = process.env.R2_PUBLIC_CDN_URL ?? '';
    return `${cdnBase}/${key}`;
}

// ── Upload / read / delete ────────────────────────────────────────────────────

/**
 * Uploads a JSON-serialisable value to R2 as `application/json`.
 * Used server-side to write project snapshots.
 */
export async function uploadJson(key: string, value: unknown): Promise<void> {
    const client = getClient();
    await client.send(
        new PutObjectCommand({
            Bucket: getBucket(),
            Key: key,
            Body: JSON.stringify(value),
            ContentType: 'application/json',
        }),
    );
}

/**
 * Generates a short-lived presigned GET URL for a private R2 object.
 * Used for project JSON reads — the client fetches the JSON directly from R2.
 *
 * Default expiry: 3600 seconds (1 hour). Keep expiry short — project JSON
 * should only be readable within the active editing session.
 */
export async function getPresignedReadUrl(
    key: string,
    options: { expiresIn?: number } = {},
): Promise<string> {
    const client = getClient();
    const command = new GetObjectCommand({ Bucket: getBucket(), Key: key });
    return getSignedUrl(client, command, { expiresIn: options.expiresIn ?? 3600 });
}

/**
 * Generates a short-lived presigned PUT URL for a browser-to-R2 direct upload.
 * Used for media uploads — no file bytes flow through Railway.
 *
 * Default expiry: 300 seconds (5 minutes). The client must start the upload
 * before the URL expires.
 */
export async function getPresignedUploadUrl(
    key: string,
    contentType: string,
    options: { expiresIn?: number } = {},
): Promise<string> {
    const client = getClient();
    const command = new PutObjectCommand({
        Bucket: getBucket(),
        Key: key,
        ContentType: contentType,
    });
    return getSignedUrl(client, command, { expiresIn: options.expiresIn ?? 300 });
}

/**
 * Deletes an R2 object by key. Used to prune old revision snapshots and
 * clean up temp keys after a copy-and-rename.
 */
export async function deleteObject(key: string): Promise<void> {
    const client = getClient();
    await client.send(new DeleteObjectCommand({ Bucket: getBucket(), Key: key }));
}

/**
 * Copies an R2 object from one key to another within the same bucket.
 * Used when a new project's temp key needs to be renamed to the canonical key
 * after the projectId is assigned by the DB.
 */
export async function copyObject(sourceKey: string, destKey: string): Promise<void> {
    const client = getClient();
    const bucket = getBucket();
    await client.send(
        new CopyObjectCommand({
            Bucket: bucket,
            CopySource: `${bucket}/${sourceKey}`,
            Key: destKey,
        }),
    );
}

export interface R2Object {
    key: string;
    size: number;
    lastModified: Date;
}

/**
 * Lists objects under a key prefix. Used to enumerate a store's media library.
 * Returns at most `maxKeys` results (default 1000 — well above practical media counts).
 *
 * The prefix must always be store-scoped (e.g. `stores/{storeHash}/media/`) so
 * one store cannot enumerate another store's objects.
 */
export async function listObjects(
    prefix: string,
    options: { maxKeys?: number } = {},
): Promise<R2Object[]> {
    const client = getClient();
    const res = await client.send(
        new ListObjectsV2Command({
            Bucket: getBucket(),
            Prefix: prefix,
            MaxKeys: options.maxKeys ?? 1000,
        }),
    );

    return (res.Contents ?? []).map((obj) => ({
        key: obj.Key ?? '',
        size: obj.Size ?? 0,
        lastModified: obj.LastModified ?? new Date(0),
    }));
}

/**
 * Downloads and parses a JSON object from R2.
 * Used server-side as a fallback when the client presigned URL flow isn't applicable
 * (e.g. server-to-server operations during reconciliation or conflict resolution).
 */
export async function downloadJson<T = unknown>(key: string): Promise<T> {
    const client = getClient();
    const res = await client.send(new GetObjectCommand({ Bucket: getBucket(), Key: key }));

    if (!res.Body) throw new Error(`R2 object not found: ${key}`);

    const text = await res.Body.transformToString('utf8');
    return JSON.parse(text) as T;
}

/**
 * Returns metadata for an object if it exists, or null for a missing key.
 * Used by draft autosave discovery without granting public read access.
 */
export async function headObject(key: string): Promise<{ lastModified: Date; size: number } | null> {
    const client = getClient();
    try {
        const res = await client.send(new HeadObjectCommand({ Bucket: getBucket(), Key: key }));
        return {
            lastModified: res.LastModified ?? new Date(0),
            size: res.ContentLength ?? 0,
        };
    } catch (error) {
        if (
            error &&
            typeof error === 'object' &&
            ('$metadata' in error) &&
            (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404
        ) {
            return null;
        }
        throw error;
    }
}
