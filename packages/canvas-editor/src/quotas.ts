/**
 * @module quotas
 * Per-channel, per-target quota rules for Canvas V2. The editor is always
 * available; these helpers only decide whether a store may create/publish a
 * new target of a given type.
 */
import type { CanvasTargetKind } from './types';

export type CanvasPlanTier = 'free' | 'starter' | 'growth' | 'pro' | 'agency';

export interface CanvasTierQuotas {
  categories: number;
  mediaBytes: number;
  pages: number | null;
  products: number;
  blogPosts: number;
  revisions: number;
  widgets: number;
}

const MB = 1_048_576;
const GB = 1_073_741_824;

export const CANVAS_V2_QUOTAS: Record<CanvasPlanTier, CanvasTierQuotas> = {
  free: { pages: 1, products: 0, blogPosts: 0, categories: 0, widgets: 0, mediaBytes: 0, revisions: 0 },
  starter: { pages: 5, products: 10, blogPosts: 5, categories: 5, widgets: 3, mediaBytes: 500 * MB, revisions: 5 },
  growth: { pages: 25, products: 50, blogPosts: 25, categories: 25, widgets: 15, mediaBytes: 2 * GB, revisions: 10 },
  pro: { pages: null, products: 250, blogPosts: 100, categories: 100, widgets: 50, mediaBytes: 10 * GB, revisions: 20 },
  agency: { pages: null, products: 1000, blogPosts: 500, categories: 500, widgets: 200, mediaBytes: 20 * GB, revisions: 20 },
};

const quotaKeyByTarget: Record<CanvasTargetKind, keyof Omit<CanvasTierQuotas, 'mediaBytes' | 'revisions'>> = {
  blog_post: 'blogPosts',
  category: 'categories',
  content_page: 'pages',
  product: 'products',
  widget: 'widgets',
};

/** Unknown tiers fail closed to free entitlements. */
export function getCanvasTierQuotas(tier: string): CanvasTierQuotas {
  return CANVAS_V2_QUOTAS[tier as CanvasPlanTier] ?? CANVAS_V2_QUOTAS.free;
}

/** Checks whether a new target can be created for the given usage count. */
export function canCreateTarget(tier: string, targetKind: CanvasTargetKind, currentCount: number): boolean {
  const quota = getCanvasTierQuotas(tier)[quotaKeyByTarget[targetKind]];
  return quota === null || currentCount < quota;
}

/** Returns the configured limit for display and server error messages. */
export function getTargetLimit(tier: string, targetKind: CanvasTargetKind): number | null {
  return getCanvasTierQuotas(tier)[quotaKeyByTarget[targetKind]];
}
