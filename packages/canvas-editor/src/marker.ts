/**
 * @module marker
 * Marker helpers for Canvas-owned regions inside BigCommerce-managed HTML
 * fields. The checksum only covers the managed region so external theme or
 * platform markup does not create false conflicts.
 */
import { createHash } from 'node:crypto';

export interface CanvasMarkerMeta {
  checksum: string;
  projectId: string;
  revision: number;
  targetKind: string;
}

export interface ParsedCanvasMarker {
  after: string;
  before: string;
  inner: string;
  meta: CanvasMarkerMeta;
}

const START = '<!-- ap-canvas:start';
const END = '<!-- ap-canvas:end -->';

/** Computes the stable checksum format stored in marker comments and Postgres. */
export function checksumManagedRegion(inner: string): string {
  return `sha256:${createHash('sha256').update(inner).digest('hex')}`;
}

/** Builds the exact managed region written into BigCommerce fields. */
export function buildCanvasMarker(meta: Omit<CanvasMarkerMeta, 'checksum'>, inner: string): string {
  const checksum = checksumManagedRegion(inner);
  return `${START} projectId="${meta.projectId}" revision="${meta.revision}" targetKind="${meta.targetKind}" checksum="${checksum}" -->\n${inner}\n${END}`;
}

/** Parses the Canvas marker region if one exists in the provided HTML field. */
export function parseCanvasMarker(body: string): ParsedCanvasMarker | null {
  const startIndex = body.indexOf(START);
  if (startIndex < 0) return null;
  const startClose = body.indexOf('-->', startIndex);
  if (startClose < 0) return null;
  const endIndex = body.indexOf(END, startClose + 3);
  if (endIndex < 0) return null;

  const startComment = body.slice(startIndex, startClose + 3);
  const inner = body.slice(startClose + 3, endIndex).replace(/^\n|\n$/g, '');
  const attr = (name: keyof CanvasMarkerMeta) => {
    const match = startComment.match(new RegExp(`${name}="([^"]*)"`));
    return match?.[1] ?? '';
  };
  const revision = Number(attr('revision'));
  if (!Number.isInteger(revision) || revision < 1) return null;

  return {
    after: body.slice(endIndex + END.length),
    before: body.slice(0, startIndex),
    inner,
    meta: {
      checksum: attr('checksum'),
      projectId: attr('projectId'),
      revision,
      targetKind: attr('targetKind'),
    },
  };
}

/** Replaces an existing Canvas marker or appends one when the target is unmanaged. */
export function spliceCanvasMarker(body: string, marker: string): string {
  const parsed = parseCanvasMarker(body);
  if (!parsed) return body.trim() ? `${body}\n${marker}` : marker;
  return `${parsed.before}${marker}${parsed.after}`;
}
