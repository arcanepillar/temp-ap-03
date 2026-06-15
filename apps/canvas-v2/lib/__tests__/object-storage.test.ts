import { afterEach, describe, expect, it } from 'vitest';
import { getR2Config, MemoryCanvasObjectStorage } from '../object-storage';

describe('Canvas V2 object storage', () => {
  const originalBucket = process.env.R2_BUCKET;
  const originalEndpoint = process.env.R2_ENDPOINT;
  const originalAccessKey = process.env.R2_ACCESS_KEY_ID;
  const originalSecret = process.env.R2_SECRET_ACCESS_KEY;
  const originalRegion = process.env.R2_REGION;

  /** Restores optional env vars without converting undefined into a string. */
  function restoreEnv(name: string, value: string | undefined) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }

  afterEach(() => {
    restoreEnv('R2_BUCKET', originalBucket);
    restoreEnv('R2_ENDPOINT', originalEndpoint);
    restoreEnv('R2_ACCESS_KEY_ID', originalAccessKey);
    restoreEnv('R2_SECRET_ACCESS_KEY', originalSecret);
    restoreEnv('R2_REGION', originalRegion);
  });

  it('stores JSON payloads behind stable object keys', async () => {
    const storage = new MemoryCanvasObjectStorage();

    await storage.putJson('stores/test/projects/rev_1.json', { ok: true });

    await expect(storage.getJson<{ ok: boolean }>('stores/test/projects/rev_1.json'))
      .resolves.toMatchObject({
        key: 'stores/test/projects/rev_1.json',
        value: { ok: true },
      });
  });

  it('requires complete R2 credentials when any R2 env is present', () => {
    process.env.R2_BUCKET = 'canvas';
    delete process.env.R2_ENDPOINT;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;

    expect(() => getR2Config()).toThrow('R2 storage requires R2_BUCKET, R2_ENDPOINT, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY.');
  });

  it('normalizes complete R2 credentials with the auto region default', () => {
    process.env.R2_BUCKET = 'canvas';
    process.env.R2_ENDPOINT = 'https://r2.example.test';
    process.env.R2_ACCESS_KEY_ID = 'key';
    process.env.R2_SECRET_ACCESS_KEY = 'secret';
    delete process.env.R2_REGION;

    expect(getR2Config()).toEqual({
      accessKeyId: 'key',
      bucket: 'canvas',
      endpoint: 'https://r2.example.test',
      region: 'auto',
      secretAccessKey: 'secret',
    });
  });
});
