/**
 * @module quality
 * Lightweight publish quality scoring for Canvas projects. This deliberately
 * stays framework-free so routes can persist the same snapshot the UI shows.
 */
import type { CanvasQualitySnapshot } from './types';

export interface CanvasQualityIssue {
  message: string;
  severity: 'error' | 'warning';
}

/** Runs deterministic checks against compiled output before publish. */
export function analyzeCanvasQuality(html: string, css: string): { issues: CanvasQualityIssue[]; snapshot: CanvasQualitySnapshot } {
  const issues: CanvasQualityIssue[] = [];
  const normalized = html.trim();

  if (!normalized) issues.push({ severity: 'error', message: 'Published output is empty.' });
  if (/<script[\s>]/i.test(normalized)) issues.push({ severity: 'error', message: 'Inline scripts are not allowed.' });
  if (/\son[a-z]+\s*=/i.test(normalized)) issues.push({ severity: 'error', message: 'Inline event handlers are not allowed.' });
  if (/<img\b(?![^>]*\balt=)/i.test(normalized)) issues.push({ severity: 'warning', message: 'Images should include alt text.' });
  if (/\bLorem ipsum\b/i.test(normalized)) issues.push({ severity: 'warning', message: 'Placeholder copy is still present.' });
  if (normalized.length + css.length > 250_000) issues.push({ severity: 'warning', message: 'Published output is large.' });

  const errorCount = issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = issues.length - errorCount;
  const score = errorCount > 0 ? 0 : Math.max(50, 100 - warningCount * 10);

  return {
    issues,
    snapshot: {
      errorCount,
      grade: errorCount > 0 ? 'blocked' : score >= 90 ? 'excellent' : score >= 75 ? 'good' : 'needs_work',
      score,
      warningCount,
    },
  };
}
