/**
 * @module targets
 * Canvas V2 target contracts and publish-field rules. BigCommerce exposes
 * channel-scoped pages/widgets, while products/categories/blog posts are often
 * storewide fields; the UI must surface that distinction before publish.
 */
import { CANVAS_TARGET_KINDS, type CanvasScopeMode, type CanvasTargetKind } from '@arcane/canvas-editor';

export { CANVAS_TARGET_KINDS, type CanvasScopeMode, type CanvasTargetKind };

export interface CanvasTargetSummary {
  channelId: number;
  kind: CanvasTargetKind;
  name: string;
  previewUrl: string | null;
  ref: string;
  scopeMode: CanvasScopeMode;
  status: 'draft' | 'published' | 'conflict' | 'unmanaged';
}

export interface PublishTargetDescriptor {
  fieldName: string;
  kind: CanvasTargetKind;
  method: 'PUT' | 'POST';
  scopeMode: CanvasScopeMode;
}

export const TARGET_PUBLISH_DESCRIPTORS: Record<CanvasTargetKind, PublishTargetDescriptor> = {
  blog_post: { fieldName: 'body', kind: 'blog_post', method: 'PUT', scopeMode: 'storewide' },
  category: { fieldName: 'description', kind: 'category', method: 'PUT', scopeMode: 'storewide' },
  content_page: { fieldName: 'body', kind: 'content_page', method: 'PUT', scopeMode: 'channel' },
  product: { fieldName: 'description', kind: 'product', method: 'PUT', scopeMode: 'storewide' },
  widget: { fieldName: 'template/configuration/placement', kind: 'widget', method: 'POST', scopeMode: 'channel' },
};

/** Validates and narrows an arbitrary target kind string. */
export function parseTargetKind(value: string): CanvasTargetKind | null {
  return (CANVAS_TARGET_KINDS as readonly string[]).includes(value) ? value as CanvasTargetKind : null;
}

/** Stable target key used by route params, logs, and in-memory test fixtures. */
export function buildTargetKey(channelId: number, kind: CanvasTargetKind, ref: string): string {
  return `channel_${channelId}/${kind}/${ref}`;
}

/** Returns true when the merchant should acknowledge storewide publishing. */
export function requiresStorewidePublishWarning(kind: CanvasTargetKind): boolean {
  return TARGET_PUBLISH_DESCRIPTORS[kind].scopeMode === 'storewide';
}
