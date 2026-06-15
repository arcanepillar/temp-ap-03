/**
 * @module media-dev-objects
 * In-memory object bytes for Canvas V2 local media uploads. Production will use
 * R2 presigned URLs directly, but local tests need the same PUT-then-read flow.
 */

export interface DevMediaObject {
  body: Uint8Array;
  contentType: string;
}

const devMediaObjects = new Map<string, DevMediaObject>();

/** Stores one locally uploaded media object under its R2-shaped key. */
export function saveDevMediaObject(key: string, object: DevMediaObject): DevMediaObject {
  devMediaObjects.set(key, object);
  return object;
}

/** Reads a locally uploaded media object for dev preview URLs. */
export function getDevMediaObject(key: string): DevMediaObject | null {
  return devMediaObjects.get(key) ?? null;
}

/** Deletes local bytes when the media metadata is removed. */
export function deleteDevMediaObject(key: string): void {
  devMediaObjects.delete(key);
}
