import { afterEach, describe, expect, it } from 'vitest';
import { MemoryCanvasProjectRepository } from '../project-repository';

describe('Canvas V2 project repository', () => {
  const originalPlanTier = process.env.CANVAS_V2_DEV_PLAN_TIER;

  afterEach(() => {
    if (originalPlanTier === undefined) {
      delete process.env.CANVAS_V2_DEV_PLAN_TIER;
      return;
    }

    process.env.CANVAS_V2_DEV_PLAN_TIER = originalPlanTier;
  });

  it('increments revisions and counts projects by channel and target kind', async () => {
    const repository = new MemoryCanvasProjectRepository();
    const base = {
      channelId: 9,
      checksum: 'sum_1',
      compiled: {
        css: '.hero{}',
        html: '<section class="hero">Hi</section>',
        projectData: { pages: [] },
      },
      quality: { errorCount: 0, grade: 'excellent' as const, score: 100, warningCount: 0 },
      scopeMode: 'channel' as const,
      storeHash: `test${crypto.randomUUID().slice(0, 8)}`,
      targetKind: 'content_page' as const,
      targetRef: '101',
    };

    const first = await repository.savePublishedProject(base);
    const second = await repository.savePublishedProject({
      ...base,
      checksum: 'sum_2',
      compiled: {
        ...base.compiled,
        projectData: { pages: [{ id: 'home' }] },
      },
    });

    expect(first.currentRevision).toBe(1);
    expect(second.currentRevision).toBe(2);
    expect(second.projectId).toBe(first.projectId);
    expect(second.r2Key).toContain('/rev_2.json');
    await expect(repository.countProjects({
      channelId: base.channelId,
      storeHash: base.storeHash,
      targetKind: base.targetKind,
    })).resolves.toBe(1);
    await expect(repository.listRevisions({
      channelId: base.channelId,
      storeHash: base.storeHash,
      targetKind: base.targetKind,
      targetRef: base.targetRef,
    })).resolves.toMatchObject([
      { revision: 2 },
      { revision: 1 },
    ]);
    await expect(repository.getRevision({
      channelId: base.channelId,
      storeHash: base.storeHash,
      targetKind: base.targetKind,
      targetRef: base.targetRef,
    }, 1)).resolves.toMatchObject({
      compiled: {
        html: '<section class="hero">Hi</section>',
        projectData: { pages: [] },
      },
      revision: 1,
    });
  });

  it('returns the scaffold plan tier without requiring a database', async () => {
    const repository = new MemoryCanvasProjectRepository();

    await expect(repository.getPlanTier('devstore')).resolves.toBe('starter');
  });

  it('retains the current revision when the plan has no revision history quota', async () => {
    process.env.CANVAS_V2_DEV_PLAN_TIER = 'free';
    const repository = new MemoryCanvasProjectRepository();
    const base = {
      channelId: 1,
      checksum: 'sum_1',
      compiled: {
        css: '.page{}',
        html: '<section>One</section>',
        projectData: { pages: [] },
      },
      quality: { errorCount: 0, grade: 'excellent' as const, score: 100, warningCount: 0 },
      scopeMode: 'channel' as const,
      storeHash: `test${crypto.randomUUID().slice(0, 8)}`,
      targetKind: 'content_page' as const,
      targetRef: '101',
    };

    await repository.savePublishedProject(base);
    await repository.savePublishedProject({
      ...base,
      checksum: 'sum_2',
      compiled: {
        ...base.compiled,
        html: '<section>Two</section>',
      },
    });

    await expect(repository.listRevisions({
      channelId: base.channelId,
      storeHash: base.storeHash,
      targetKind: base.targetKind,
      targetRef: base.targetRef,
    })).resolves.toMatchObject([{ revision: 2 }]);
    await expect(repository.getRevision({
      channelId: base.channelId,
      storeHash: base.storeHash,
      targetKind: base.targetKind,
      targetRef: base.targetRef,
    }, 1)).resolves.toBeNull();
  });
});
