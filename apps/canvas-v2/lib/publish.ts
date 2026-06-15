/**
 * @module publish
 * Target-aware publish assembly for Canvas V2. The BigCommerce write itself is
 * performed by app route adapters; this module builds the marker-wrapped body
 * and records whether the target field is channel-scoped or storewide.
 */
import { buildAnimationRuntimeTag, buildCanvasMarker, withAnimationCss, withCanvasBlockCss, withResponsiveStyleCss, withResponsiveVisibilityCss, type CanvasCompiledOutput, type CanvasQualitySnapshot } from '@arcane/canvas-editor';
import { analyzeCanvasQuality } from '@arcane/canvas-editor';
import { validateCompiledOutput } from './sanitize';
import type { CanvasFontSource } from './settings';
import { TARGET_PUBLISH_DESCRIPTORS, type CanvasTargetKind } from './targets';

export interface AssemblePublishInput {
  compiled: CanvasCompiledOutput;
  fonts?: CanvasFontSource[];
  projectId: string;
  revision: number;
  runtimeUrl?: string;
  targetKind: CanvasTargetKind;
}

export interface AssemblePublishResult {
  fieldName: string;
  markerHtml: string;
  quality: CanvasQualitySnapshot;
  scopeMode: 'channel' | 'storewide';
}

/** Builds stylesheet links for merchant-provided font CSS without hosting font files in Canvas. */
function buildFontLinkTags(fonts: CanvasFontSource[] = []): string {
  return fonts
    .map((font) => `<link rel="stylesheet" href="${escapeHtmlAttribute(font.stylesheetUrl)}" data-ap-font="${escapeHtmlAttribute(font.family)}">`)
    .join('\n');
}

/** Escapes settings-derived values before inserting them into marker HTML. */
function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Builds the field payload that a target-specific BC adapter will write. */
export function assemblePublishPayload(input: AssemblePublishInput): AssemblePublishResult {
  const sanitizeResult = validateCompiledOutput(input.compiled);
  if (!sanitizeResult.safe) {
    throw new Error(sanitizeResult.issues.map((issue) => issue.message).join(' '));
  }

  const css = withAnimationCss(input.compiled.html, withResponsiveVisibilityCss(input.compiled.html, withResponsiveStyleCss(input.compiled.html, withCanvasBlockCss(input.compiled.html, input.compiled.css))));
  const fontLinks = buildFontLinkTags(input.fonts);
  const runtime = input.runtimeUrl ? `\n${buildAnimationRuntimeTag(input.compiled.html, input.runtimeUrl)}` : '';
  const inner = `${fontLinks ? `${fontLinks}\n` : ''}<style>${css}</style>\n<div class="ap-canvas">${input.compiled.html}</div>${runtime}`;
  const markerHtml = buildCanvasMarker({
    projectId: input.projectId,
    revision: input.revision,
    targetKind: input.targetKind,
  }, inner);
  const descriptor = TARGET_PUBLISH_DESCRIPTORS[input.targetKind];
  const qualityReport = analyzeCanvasQuality(input.compiled.html, css);

  if (qualityReport.snapshot.errorCount > 0) {
    throw new Error(qualityReport.issues.map((issue) => issue.message).join(' '));
  }

  return {
    fieldName: descriptor.fieldName,
    markerHtml,
    quality: qualityReport.snapshot,
    scopeMode: descriptor.scopeMode,
  };
}
