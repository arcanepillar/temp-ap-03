/**
 * @module r2-keys
 * R2 key builders for Canvas V2. Callers pass already-authenticated store
 * context; these functions never accept arbitrary prefixes from the browser.
 */
import type { CanvasTargetKind } from './targets';

export interface TargetKeyInput {
  channelId: number;
  kind: CanvasTargetKind;
  storeHash: string;
  targetRef: string;
}

/** Key for immutable project revision JSON. */
export function projectRevisionKey(input: TargetKeyInput & { revision: number }): string {
  return `stores/${input.storeHash}/projects/channel_${input.channelId}/${input.kind}/${input.targetRef}/rev_${input.revision}.json`;
}

/** Key for the mutable private autosave draft JSON. */
export function draftKey(input: TargetKeyInput): string {
  return `stores/${input.storeHash}/drafts/channel_${input.channelId}/${input.kind}/${input.targetRef}.json`;
}

/** Prefix-scoped key for merchant-uploaded public media. */
export function mediaKey(storeHash: string, id: string, filename: string): string {
  return `stores/${storeHash}/media/${id}-${filename}`;
}

/** Key for saved reusable block JSON. */
export function customBlockKey(storeHash: string, id: string): string {
  return `stores/${storeHash}/custom-blocks/${id}.json`;
}
