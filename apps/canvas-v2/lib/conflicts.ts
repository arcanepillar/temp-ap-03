/**
 * @module conflicts
 * Conflict helpers for Canvas V2 publishes. BigCommerce fields can be edited
 * outside Canvas, so live marker checks must compare the last known checksum
 * before overwriting managed regions.
 */
import { parseCanvasMarker } from '@arcane/canvas-editor';

export interface CanvasConflictCheck {
  currentChecksum: string | null;
  hasCanvasMarker: boolean;
  status: 'clean' | 'conflict' | 'unmanaged';
}

/**
 * Compares a stored checksum with the currently loaded BigCommerce field body.
 * Unmanaged fields are not conflicts; they become managed on first publish.
 */
export function checkCanvasConflict(fieldBody: string, expectedChecksum: string | null): CanvasConflictCheck {
  const parsed = parseCanvasMarker(fieldBody);
  if (!parsed) {
    return { currentChecksum: null, hasCanvasMarker: false, status: 'unmanaged' };
  }

  if (expectedChecksum && parsed.meta.checksum !== expectedChecksum) {
    return { currentChecksum: parsed.meta.checksum, hasCanvasMarker: true, status: 'conflict' };
  }

  return { currentChecksum: parsed.meta.checksum, hasCanvasMarker: true, status: 'clean' };
}
