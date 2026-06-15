/**
 * @module object-storage
 * JSON object-storage boundary for Canvas V2. R2 owns canonical editor payloads
 * in production; the memory adapter keeps scaffold tests and local Hono demos
 * independent from Cloudflare credentials.
 */
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export interface StoredJsonObject<T> {
  key: string;
  updatedAt: string;
  value: T;
}

export interface CanvasObjectStorage {
  deleteObject(key: string): Promise<void>;
  getJson<T>(key: string): Promise<StoredJsonObject<T> | null>;
  putJson<T>(key: string, value: T): Promise<StoredJsonObject<T>>;
}

const memoryObjects = new Map<string, StoredJsonObject<unknown>>();
let memoryStorage: MemoryCanvasObjectStorage | null = null;
let r2Storage: R2CanvasObjectStorage | null = null;
let r2Client: S3Client | null = null;

export interface R2Config {
  accessKeyId: string;
  bucket: string;
  endpoint: string;
  region: string;
  secretAccessKey: string;
}

/** Reads Cloudflare R2 credentials from env and fails closed on partial config. */
export function getR2Config(): R2Config | null {
  const bucket = process.env.R2_BUCKET;
  const endpoint = process.env.R2_ENDPOINT;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const region = process.env.R2_REGION ?? 'auto';
  const provided = [bucket, endpoint, accessKeyId, secretAccessKey].filter(Boolean).length;

  if (provided === 0) return null;
  if (!bucket || !endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error('R2 storage requires R2_BUCKET, R2_ENDPOINT, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY.');
  }

  return { accessKeyId, bucket, endpoint, region, secretAccessKey };
}

/** Returns the shared S3-compatible R2 client for server-side object access. */
export function getR2Client(config = getR2Config()): S3Client {
  if (!config) {
    throw new Error('R2 storage is not configured.');
  }

  r2Client ??= new S3Client({
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    endpoint: config.endpoint,
    forcePathStyle: true,
    region: config.region,
  });
  return r2Client;
}

/** Converts the SDK's streaming response body into text for JSON payloads. */
async function streamToText(body: unknown): Promise<string> {
  if (
    body
    && typeof body === 'object'
    && 'transformToString' in body
    && typeof body.transformToString === 'function'
  ) {
    return body.transformToString();
  }

  const chunks: Uint8Array[] = [];
  for await (const chunk of body as AsyncIterable<Uint8Array | Buffer | string>) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * In-memory JSON object store. It uses the same key strings as R2 so route
 * tests exercise production path construction without network credentials.
 */
export class MemoryCanvasObjectStorage implements CanvasObjectStorage {
  async deleteObject(key: string): Promise<void> {
    memoryObjects.delete(key);
  }

  async getJson<T>(key: string): Promise<StoredJsonObject<T> | null> {
    const item = memoryObjects.get(key);
    if (!item) return null;
    return item as StoredJsonObject<T>;
  }

  async putJson<T>(key: string, value: T): Promise<StoredJsonObject<T>> {
    const item: StoredJsonObject<T> = {
      key,
      updatedAt: new Date().toISOString(),
      value,
    };
    memoryObjects.set(key, item as StoredJsonObject<unknown>);
    return item;
  }
}

/**
 * R2-backed JSON object store. Canvas project JSON is kept out of Postgres so
 * large editor payloads do not bloat relational rows or migration snapshots.
 */
export class R2CanvasObjectStorage implements CanvasObjectStorage {
  constructor(
    private readonly config: R2Config,
    private readonly client: S3Client = getR2Client(config),
  ) {}

  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({
      Bucket: this.config.bucket,
      Key: key,
    }));
  }

  async getJson<T>(key: string): Promise<StoredJsonObject<T> | null> {
    try {
      const response = await this.client.send(new GetObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
      }));
      if (!response.Body) return null;

      return {
        key,
        updatedAt: response.LastModified?.toISOString() ?? new Date().toISOString(),
        value: JSON.parse(await streamToText(response.Body)) as T,
      };
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NoSuchKey' || name === 'NotFound') return null;
      throw error;
    }
  }

  async putJson<T>(key: string, value: T): Promise<StoredJsonObject<T>> {
    const item: StoredJsonObject<T> = {
      key,
      updatedAt: new Date().toISOString(),
      value,
    };
    await this.client.send(new PutObjectCommand({
      Body: JSON.stringify(value),
      Bucket: this.config.bucket,
      ContentType: 'application/json; charset=utf-8',
      Key: key,
    }));
    return item;
  }
}

/**
 * Returns the configured object storage adapter. The R2 implementation will
 * replace this factory branch once credentials and signing policy are wired.
 */
export function getCanvasObjectStorage(): CanvasObjectStorage {
  if (process.env.CANVAS_V2_STORAGE_ADAPTER === 'r2') {
    const config = getR2Config();
    if (!config) throw new Error('CANVAS_V2_STORAGE_ADAPTER=r2 requires R2 credentials.');
    r2Storage ??= new R2CanvasObjectStorage(config);
    return r2Storage;
  }

  memoryStorage ??= new MemoryCanvasObjectStorage();
  return memoryStorage;
}
