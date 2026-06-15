import type React from 'react';

/**
 * @module types
 * Shared Canvas editor contracts used by the app shell, route handlers, and
 * GrapesJS React UI. The package is target-agnostic so the same editor can
 * publish pages, catalog entities, blog posts, and BigCommerce widgets.
 */

export const CANVAS_TARGET_KINDS = [
  'content_page',
  'product',
  'category',
  'blog_post',
  'widget',
] as const;

export type CanvasTargetKind = typeof CANVAS_TARGET_KINDS[number];

export type CanvasProjectStatus = 'draft' | 'published' | 'conflict';

export type CanvasScopeMode = 'channel' | 'storewide';

export interface CanvasTargetRef {
  channelId: number;
  kind: CanvasTargetKind;
  ref: string;
}

export interface CanvasProjectRecord extends CanvasTargetRef {
  checksum: string;
  currentRevision: number;
  lastPublishedAt: string | null;
  latestQualityReportJson: CanvasQualitySnapshot | null;
  projectId: string;
  r2Key: string;
  scopeMode: CanvasScopeMode;
  status: CanvasProjectStatus;
  storeHash: string;
}

export interface CanvasCompiledOutput {
  css: string;
  html: string;
  projectData: Record<string, unknown>;
}

export interface CanvasQualitySnapshot {
  errorCount: number;
  grade: 'excellent' | 'good' | 'needs_work' | 'blocked';
  score: number;
  warningCount: number;
}

export interface CanvasFontSource {
  family: string;
  stylesheetUrl: string;
}

export type CanvasBindingKind = 'blog_post' | 'brand' | 'category' | 'product';

export interface CanvasBindingOption {
  kind: CanvasBindingKind;
  label: string;
  ref: string;
  url?: string;
}

export interface CanvasEditorSlotContext {
  closeRail(): void;
  insertHtml(html: string): void;
  insertOrReplaceImage(url: string, alt?: string): void;
  selectedIsImage: boolean;
}

export type CanvasEditorSlot = React.ReactNode | ((context: CanvasEditorSlotContext) => React.ReactNode);

export interface CanvasEditorSlots {
  blocks?: CanvasEditorSlot;
  history?: CanvasEditorSlot;
  layers?: CanvasEditorSlot;
  media?: CanvasEditorSlot;
  myBlocks?: CanvasEditorSlot;
  settings?: CanvasEditorSlot;
  symbols?: CanvasEditorSlot;
}
