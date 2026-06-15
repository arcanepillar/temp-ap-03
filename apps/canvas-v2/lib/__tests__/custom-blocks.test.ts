import { describe, expect, it } from 'vitest';
import { MemoryCanvasCustomBlockRepository } from '../custom-blocks';
import { MemoryCanvasObjectStorage } from '../object-storage';

describe('Canvas V2 custom blocks', () => {
  it('stores block metadata and payload under the custom-blocks key prefix', async () => {
    const storage = new MemoryCanvasObjectStorage();
    const repository = new MemoryCanvasCustomBlockRepository(storage);
    const storeHash = `test${crypto.randomUUID().slice(0, 8)}`;

    const block = await repository.saveBlock({
      name: 'Hero',
      payload: {
        css: '.hero{}',
        html: '<section class="hero">Hero</section>',
        projectData: { type: 'section' },
      },
      storeHash,
    });
    const blocks = await repository.listBlocks(storeHash);
    const detail = await repository.getBlock(storeHash, block.id);
    const payload = await storage.getJson(block.r2Key);

    expect(block.r2Key).toContain(`stores/${storeHash}/custom-blocks/block_`);
    expect(blocks).toHaveLength(1);
    expect(detail?.payload.html).toBe('<section class="hero">Hero</section>');
    expect(payload?.value).toEqual({
      css: '.hero{}',
      html: '<section class="hero">Hero</section>',
      projectData: { type: 'section' },
    });
  });
});
