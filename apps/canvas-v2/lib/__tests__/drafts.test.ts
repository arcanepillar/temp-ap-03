import { describe, expect, it } from 'vitest';
import { loadCanvasDraft, saveCanvasDraft } from '../drafts';
import { MemoryCanvasObjectStorage } from '../object-storage';

describe('Canvas V2 drafts', () => {
  it('stores mutable draft JSON at the target draft key', async () => {
    const storage = new MemoryCanvasObjectStorage();
    const identity = {
      channelId: 3,
      storeHash: `test${crypto.randomUUID().slice(0, 8)}`,
      targetKind: 'product' as const,
      targetRef: '205',
    };

    const saved = await saveCanvasDraft(identity, {
      css: '.product{}',
      html: '<section class="product">Draft</section>',
      projectData: { pages: [{ id: 'draft' }] },
    }, storage);
    const loaded = await loadCanvasDraft(identity, storage);

    expect(saved.key).toBe(`stores/${identity.storeHash}/drafts/channel_3/product/205.json`);
    expect(loaded?.payload.compiled.projectData).toEqual({ pages: [{ id: 'draft' }] });
    expect(loaded?.payload.savedAt).toBe(saved.payload.savedAt);
  });
});
