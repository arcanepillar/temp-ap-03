/**
 * @module sanitize
 * Publish-time safety checks for Canvas V2 compiled output. BigCommerce fields
 * accept HTML, so unsafe active content must be rejected before adapter writes.
 */
import type { CanvasCompiledOutput } from '@arcane/canvas-editor';

export interface SanitizeIssue {
  message: string;
  rule: string;
}

export interface SanitizeResult {
  issues: SanitizeIssue[];
  safe: boolean;
}

/**
 * Validates editor output for active content and unsafe URL attributes. This is
 * intentionally conservative until custom-code endpoints are explicitly added.
 */
export function validateCompiledOutput(compiled: CanvasCompiledOutput): SanitizeResult {
  const issues: SanitizeIssue[] = [];
  const html = compiled.html;
  const css = compiled.css;

  if (/<script[\s>]/i.test(html)) issues.push({ message: 'Inline scripts are not allowed.', rule: 'script-tag' });
  if (/\son[a-z]+\s*=/i.test(html)) issues.push({ message: 'Inline event handlers are not allowed.', rule: 'event-handler' });
  if (/\s(?:href|src|xlink:href)\s*=\s*["']?\s*javascript:/i.test(html)) issues.push({ message: 'JavaScript URLs are not allowed.', rule: 'javascript-url' });
  if (/\sstyle\s*=\s*["'][^"']*\burl\(\s*[^)]*javascript:/i.test(html)) issues.push({ message: 'JavaScript inline style URLs are not allowed.', rule: 'inline-style-javascript-url' });
  if (/\ssrcdoc\s*=/i.test(html)) issues.push({ message: 'Inline iframe documents are not allowed.', rule: 'iframe-srcdoc' });
  if (/<(?:iframe|object|embed)\b/i.test(html)) issues.push({ message: 'Embedded active documents are not allowed.', rule: 'embedded-document' });
  if (/<foreignObject\b/i.test(html)) issues.push({ message: 'SVG foreignObject content is not allowed.', rule: 'svg-foreign-object' });
  if (/<form\b/i.test(html) && /\saction\s*=/i.test(html)) issues.push({ message: 'Form actions require an approved endpoint.', rule: 'form-action' });
  if (/\burl\(\s*(['"]?)\s*javascript:/i.test(css)) issues.push({ message: 'JavaScript CSS URLs are not allowed.', rule: 'css-javascript-url' });
  if (/@import\s+(['"]?)\s*javascript:/i.test(css)) issues.push({ message: 'JavaScript CSS imports are not allowed.', rule: 'css-javascript-import' });
  if (/\bbehavior\s*:/i.test(css)) issues.push({ message: 'Legacy CSS behaviors are not allowed.', rule: 'css-behavior' });
  if (/expression\s*\(/i.test(css)) issues.push({ message: 'CSS expressions are not allowed.', rule: 'css-expression' });

  return {
    issues,
    safe: issues.length === 0,
  };
}
