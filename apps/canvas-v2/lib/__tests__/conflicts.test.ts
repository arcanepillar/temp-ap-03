import { describe, expect, it } from 'vitest';
import { buildCanvasMarker } from '@arcane/canvas-editor';
import { checkCanvasConflict } from '../conflicts';

describe('Canvas V2 conflict checks', () => {
  it('treats unmanaged fields as publishable', () => {
    expect(checkCanvasConflict('<p>Existing merchant content</p>', 'sha256:x')).toEqual({
      currentChecksum: null,
      hasCanvasMarker: false,
      status: 'unmanaged',
    });
  });

  it('detects checksum mismatches in managed fields', () => {
    const marker = buildCanvasMarker({ projectId: 'proj_1', revision: 1, targetKind: 'product' }, '<section>Live</section>');

    expect(checkCanvasConflict(marker, 'sha256:stale')).toMatchObject({
      hasCanvasMarker: true,
      status: 'conflict',
    });
  });

  it('marks matching managed fields as clean', () => {
    const marker = buildCanvasMarker({ projectId: 'proj_1', revision: 1, targetKind: 'product' }, '<section>Live</section>');
    const checksum = checkCanvasConflict(marker, null).currentChecksum;

    expect(checkCanvasConflict(marker, checksum)).toEqual({
      currentChecksum: checksum,
      hasCanvasMarker: true,
      status: 'clean',
    });
  });
});
