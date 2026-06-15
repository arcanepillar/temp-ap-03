import { describe, expect, it } from 'vitest';
import { buildCanvasMarker, checksumManagedRegion, parseCanvasMarker, spliceCanvasMarker } from '../marker';

describe('Canvas marker helpers', () => {
  it('builds and parses a marker with managed-region checksum', () => {
    const inner = '<style>.x{color:red}</style><div>Hi</div>';
    const marker = buildCanvasMarker({ projectId: 'proj_1', revision: 2, targetKind: 'product' }, inner);
    const parsed = parseCanvasMarker(`before ${marker} after`);

    expect(parsed?.inner).toBe(inner);
    expect(parsed?.meta).toEqual({
      checksum: checksumManagedRegion(inner),
      projectId: 'proj_1',
      revision: 2,
      targetKind: 'product',
    });
  });

  it('splices an existing marker without touching surrounding HTML', () => {
    const oldMarker = buildCanvasMarker({ projectId: 'old', revision: 1, targetKind: 'content_page' }, '<div>Old</div>');
    const newMarker = buildCanvasMarker({ projectId: 'new', revision: 2, targetKind: 'content_page' }, '<div>New</div>');

    expect(spliceCanvasMarker(`<p>A</p>${oldMarker}<p>B</p>`, newMarker)).toBe(`<p>A</p>${newMarker}<p>B</p>`);
  });
});
