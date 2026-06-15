/**
 * @module drafts
 * Draft payload helpers for Canvas V2. Drafts are target-scoped object-storage
 * JSON so merchants can safely autosave without touching BigCommerce fields.
 */
import type { CanvasCompiledOutput } from '@arcane/canvas-editor';
import { getCanvasObjectStorage, type CanvasObjectStorage } from './object-storage';
import { draftKey } from './r2-keys';
import type { ProjectIdentity } from './project-repository';

export interface CanvasDraftPayload extends ProjectIdentity {
  compiled: CanvasCompiledOutput;
  savedAt: string;
}

export interface StoredCanvasDraft {
  key: string;
  payload: CanvasDraftPayload;
  updatedAt: string;
}

/**
 * Persists the latest private draft for one store/channel/target identity.
 * The mutable draft key is separate from immutable revision keys by design.
 */
export async function saveCanvasDraft(
  identity: ProjectIdentity,
  compiled: CanvasCompiledOutput,
  storage: CanvasObjectStorage = getCanvasObjectStorage(),
): Promise<StoredCanvasDraft> {
  const key = draftKey({
    channelId: identity.channelId,
    kind: identity.targetKind,
    storeHash: identity.storeHash,
    targetRef: identity.targetRef,
  });
  const saved = await storage.putJson<CanvasDraftPayload>(key, {
    ...identity,
    compiled,
    savedAt: new Date().toISOString(),
  });

  return { key, payload: saved.value, updatedAt: saved.updatedAt };
}

/** Loads the mutable draft payload for one target if autosave data exists. */
export async function loadCanvasDraft(
  identity: ProjectIdentity,
  storage: CanvasObjectStorage = getCanvasObjectStorage(),
): Promise<StoredCanvasDraft | null> {
  const key = draftKey({
    channelId: identity.channelId,
    kind: identity.targetKind,
    storeHash: identity.storeHash,
    targetRef: identity.targetRef,
  });
  const stored = await storage.getJson<CanvasDraftPayload>(key);
  if (!stored) return null;

  return { key, payload: stored.value, updatedAt: stored.updatedAt };
}

/** Deletes the mutable draft so reload can fall back to the published revision. */
export async function deleteCanvasDraft(
  identity: ProjectIdentity,
  storage: CanvasObjectStorage = getCanvasObjectStorage(),
): Promise<{ key: string }> {
  const key = draftKey({
    channelId: identity.channelId,
    kind: identity.targetKind,
    storeHash: identity.storeHash,
    targetRef: identity.targetRef,
  });
  await storage.deleteObject(key);
  return { key };
}
