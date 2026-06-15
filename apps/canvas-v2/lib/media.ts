/**
 * @module media
 * Media upload intent helpers for Canvas V2. Production will swap the dev URL
 * for an R2 presigned PUT URL, but callers already receive the final key shape
 * and validation semantics used by the media library.
 */
import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getCanvasObjectStorage, type CanvasObjectStorage } from './object-storage';
import { getR2Client, getR2Config } from './object-storage';
import { mediaKey } from './r2-keys';

export interface CreateMediaUploadIntentInput {
  contentType: string;
  filename: string;
  size: number;
  storeHash: string;
}

export interface MediaUploadIntent {
  asset: CanvasMediaAsset;
  expiresInSeconds: number;
  headers: Record<string, string>;
  id: string;
  key: string;
  method: 'PUT';
  publicUrl: string | null;
  uploadUrl: string;
}

export interface CanvasMediaAsset {
  contentType: string;
  createdAt: string;
  filename: string;
  id: string;
  key: string;
  publicUrl: string | null;
  size: number;
  status: 'pending' | 'ready';
}

export interface CanvasMediaRepository {
  completeUpload(storeHash: string, id: string): Promise<CanvasMediaAsset | null>;
  createUploadIntent(input: CreateMediaUploadIntentInput): Promise<MediaUploadIntent>;
  deleteAsset(storeHash: string, id: string): Promise<CanvasMediaAsset | null>;
  listAssets(storeHash: string): Promise<CanvasMediaAsset[]>;
}

const ALLOWED_IMAGE_TYPES = new Set([
  'image/avif',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/svg+xml',
  'image/webp',
]);

const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
let mediaRepository: MemoryCanvasMediaRepository | null = null;
let r2MediaRepository: R2CanvasMediaRepository | null = null;

/** Sanitizes filenames before including them in merchant-scoped object keys. */
function sanitizeFilename(filename: string): string {
  const sanitized = filename.trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return sanitized || 'upload';
}

/** Object-storage index key for one merchant's media metadata list. */
function mediaIndexKey(storeHash: string): string {
  return `stores/${storeHash}/media/index.json`;
}

/**
 * Builds a validated upload intent for one media object. The returned URL is a
 * dev placeholder until the R2 signer is wired, but the key is production-safe.
 */
export function createMediaUploadIntent(input: CreateMediaUploadIntentInput): MediaUploadIntent {
  if (!ALLOWED_IMAGE_TYPES.has(input.contentType)) {
    throw new Error('Unsupported media content type.');
  }

  if (!Number.isFinite(input.size) || input.size <= 0 || input.size > MAX_MEDIA_BYTES) {
    throw new Error('Media file size is outside the allowed range.');
  }

  const id = crypto.randomUUID();
  const filename = sanitizeFilename(input.filename);
  const key = mediaKey(input.storeHash, id, filename);
  const asset: CanvasMediaAsset = {
    contentType: input.contentType,
    createdAt: new Date().toISOString(),
    filename,
    id,
    key,
    publicUrl: null,
    size: input.size,
    status: 'pending',
  };

  return {
    asset,
    expiresInSeconds: 900,
    headers: { 'content-type': input.contentType },
    id,
    key,
    method: 'PUT',
    publicUrl: null,
    uploadUrl: `/api/media/dev-upload/${encodeURIComponent(key)}`,
  };
}

/** Builds the public URL for an R2 object when a CDN/public bucket host exists. */
function publicR2Url(key: string): string | null {
  const baseUrl = process.env.R2_PUBLIC_URL?.replace(/\/+$/, '');
  return baseUrl ? `${baseUrl}/${key.split('/').map(encodeURIComponent).join('/')}` : null;
}

/**
 * Media repository backed by JSON object storage. Production R2 metadata can
 * keep this contract while swapping how binary objects are uploaded/served.
 */
export class MemoryCanvasMediaRepository implements CanvasMediaRepository {
  constructor(private readonly storage: CanvasObjectStorage = getCanvasObjectStorage()) {}

  async completeUpload(storeHash: string, id: string): Promise<CanvasMediaAsset | null> {
    const assets = await this.listAssets(storeHash);
    const asset = assets.find((item) => item.id === id);
    if (!asset) return null;

    const completed: CanvasMediaAsset = {
      ...asset,
      publicUrl: `/api/media/dev-object/${encodeURIComponent(asset.key)}`,
      status: 'ready',
    };
    await this.storage.putJson(mediaIndexKey(storeHash), assets.map((item) => item.id === id ? completed : item));
    return completed;
  }

  async createUploadIntent(input: CreateMediaUploadIntentInput): Promise<MediaUploadIntent> {
    const intent = createMediaUploadIntent(input);
    const assets = await this.listAssets(input.storeHash);
    await this.storage.putJson(mediaIndexKey(input.storeHash), [intent.asset, ...assets]);
    return intent;
  }

  async deleteAsset(storeHash: string, id: string): Promise<CanvasMediaAsset | null> {
    const assets = await this.listAssets(storeHash);
    const deleted = assets.find((asset) => asset.id === id) ?? null;
    if (!deleted) return null;

    await this.storage.deleteObject(deleted.key);
    await this.storage.putJson(mediaIndexKey(storeHash), assets.filter((asset) => asset.id !== id));
    return deleted;
  }

  async listAssets(storeHash: string): Promise<CanvasMediaAsset[]> {
    return (await this.storage.getJson<CanvasMediaAsset[]>(mediaIndexKey(storeHash)))?.value ?? [];
  }
}

/**
 * R2 media repository. Binary uploads go directly from the browser to R2 via a
 * short-lived signed PUT URL while metadata remains in the Canvas media index.
 */
export class R2CanvasMediaRepository implements CanvasMediaRepository {
  constructor(
    private readonly storage: CanvasObjectStorage = getCanvasObjectStorage(),
  ) {}

  async completeUpload(storeHash: string, id: string): Promise<CanvasMediaAsset | null> {
    const assets = await this.listAssets(storeHash);
    const asset = assets.find((item) => item.id === id);
    if (!asset) return null;

    const completed: CanvasMediaAsset = {
      ...asset,
      publicUrl: publicR2Url(asset.key),
      status: 'ready',
    };
    await this.storage.putJson(mediaIndexKey(storeHash), assets.map((item) => item.id === id ? completed : item));
    return completed;
  }

  async createUploadIntent(input: CreateMediaUploadIntentInput): Promise<MediaUploadIntent> {
    const baseIntent = createMediaUploadIntent(input);
    const config = getR2Config();
    if (!config) throw new Error('R2 media uploads require R2 credentials.');

    const uploadUrl = await getSignedUrl(
      getR2Client(config),
      new PutObjectCommand({
        Bucket: config.bucket,
        ContentType: input.contentType,
        Key: baseIntent.key,
      }),
      { expiresIn: baseIntent.expiresInSeconds },
    );
    const intent: MediaUploadIntent = {
      ...baseIntent,
      publicUrl: publicR2Url(baseIntent.key),
      uploadUrl,
    };
    const assets = await this.listAssets(input.storeHash);
    await this.storage.putJson(mediaIndexKey(input.storeHash), [intent.asset, ...assets]);
    return intent;
  }

  async deleteAsset(storeHash: string, id: string): Promise<CanvasMediaAsset | null> {
    const assets = await this.listAssets(storeHash);
    const deleted = assets.find((asset) => asset.id === id) ?? null;
    if (!deleted) return null;

    const config = getR2Config();
    if (config) {
      await getR2Client(config).send(new DeleteObjectCommand({
        Bucket: config.bucket,
        Key: deleted.key,
      }));
    }
    await this.storage.putJson(mediaIndexKey(storeHash), assets.filter((asset) => asset.id !== id));
    return deleted;
  }

  async listAssets(storeHash: string): Promise<CanvasMediaAsset[]> {
    return (await this.storage.getJson<CanvasMediaAsset[]>(mediaIndexKey(storeHash)))?.value ?? [];
  }
}

/** Returns the current media repository. */
export function getCanvasMediaRepository(): CanvasMediaRepository {
  if (process.env.CANVAS_V2_STORAGE_ADAPTER === 'r2') {
    r2MediaRepository ??= new R2CanvasMediaRepository();
    return r2MediaRepository;
  }

  mediaRepository ??= new MemoryCanvasMediaRepository();
  return mediaRepository;
}
