import { describe, expect, it } from 'vitest';
import { MemoryCanvasMediaRepository, createMediaUploadIntent } from '../media';
import { MemoryCanvasObjectStorage } from '../object-storage';

describe('Canvas V2 media upload intents', () => {
  it('builds merchant-scoped upload keys with sanitized filenames', () => {
    const intent = createMediaUploadIntent({
      contentType: 'image/webp',
      filename: 'Hero Image (Final).webp',
      size: 1024,
      storeHash: 'abc123',
    });

    expect(intent.key).toMatch(/^stores\/abc123\/media\/.+-Hero-Image-Final-.webp$/);
    expect(intent.method).toBe('PUT');
    expect(intent.headers).toEqual({ 'content-type': 'image/webp' });
  });

  it('rejects unsupported content types', () => {
    expect(() => createMediaUploadIntent({
      contentType: 'text/html',
      filename: 'x.html',
      size: 1024,
      storeHash: 'abc123',
    })).toThrow('Unsupported media content type.');
  });

  it('lists and deletes media metadata from object storage', async () => {
    const repository = new MemoryCanvasMediaRepository(new MemoryCanvasObjectStorage());
    const storeHash = `test${crypto.randomUUID().slice(0, 8)}`;
    const intent = await repository.createUploadIntent({
      contentType: 'image/png',
      filename: 'image.png',
      size: 2048,
      storeHash,
    });

    await expect(repository.listAssets(storeHash)).resolves.toMatchObject([
      { filename: 'image.png', id: intent.id, status: 'pending' },
    ]);
    await expect(repository.completeUpload(storeHash, intent.id)).resolves.toMatchObject({
      id: intent.id,
      publicUrl: expect.stringContaining('/api/media/dev-object/'),
      status: 'ready',
    });
    await expect(repository.deleteAsset(storeHash, intent.id)).resolves.toMatchObject({ id: intent.id });
    await expect(repository.listAssets(storeHash)).resolves.toEqual([]);
  });
});
