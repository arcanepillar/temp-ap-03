import { describe, expect, it } from 'vitest';
import { MemoryCanvasWidgetMappingRepository } from '../widget-mappings';

describe('Canvas V2 widget mappings', () => {
  it('saves and replaces widget UUID mappings by store/channel/target', async () => {
    const repository = new MemoryCanvasWidgetMappingRepository();
    const storeHash = `test${crypto.randomUUID().slice(0, 8)}`;

    await repository.saveMapping({
      channelId: 1,
      configurationUuid: 'widget_1',
      placementUuid: 'placement_1',
      storeHash,
      targetRef: 'home-hero',
      templateUuid: 'template_1',
    });
    await repository.saveMapping({
      channelId: 1,
      configurationUuid: 'widget_2',
      placementUuid: 'placement_2',
      storeHash,
      targetRef: 'home-hero',
      templateUuid: 'template_2',
    });

    await expect(repository.getMapping(storeHash, 1, 'home-hero')).resolves.toEqual({
      channelId: 1,
      configurationUuid: 'widget_2',
      placementUuid: 'placement_2',
      storeHash,
      targetRef: 'home-hero',
      templateUuid: 'template_2',
    });
  });
});
