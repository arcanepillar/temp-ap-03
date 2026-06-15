import { describe, expect, it } from 'vitest';
import { validateCompiledOutput } from '../sanitize';

describe('Canvas V2 publish sanitizer', () => {
  it('allows static form markup without an action', () => {
    const result = validateCompiledOutput({
      css: '',
      html: '<form><input name="email"></form>',
      projectData: {},
    });

    expect(result.safe).toBe(true);
  });

  it('rejects active content and unsafe attributes', () => {
    const result = validateCompiledOutput({
      css: '',
      html: '<svg onload="alert(1)"></svg><a href="javascript:alert(1)">x</a><iframe srcdoc="<p>x</p>"></iframe><form action="/x"></form>',
      projectData: {},
    });

    expect(result.safe).toBe(false);
    expect(result.issues.map((issue) => issue.rule)).toEqual(expect.arrayContaining([
      'event-handler',
      'javascript-url',
      'iframe-srcdoc',
      'embedded-document',
      'form-action',
    ]));
  });

  it('rejects unsafe CSS execution surfaces', () => {
    const result = validateCompiledOutput({
      css: '@import "javascript:alert(1)";.x{background:url("javascript:alert(1)");behavior:url(test.htc);width:expression(alert(1));}',
      html: '<section>Safe HTML</section>',
      projectData: {},
    });

    expect(result.safe).toBe(false);
    expect(result.issues.map((issue) => issue.rule)).toEqual(expect.arrayContaining([
      'css-javascript-url',
      'css-javascript-import',
      'css-behavior',
      'css-expression',
    ]));
  });

  it('rejects SVG foreignObject and inline style JavaScript URLs', () => {
    const result = validateCompiledOutput({
      css: '@import "javascript:alert(1)";',
      html: '<svg><foreignObject><body>Bad</body></foreignObject></svg><div style="background:url(javascript:alert(1))"></div>',
      projectData: {},
    });

    expect(result.safe).toBe(false);
    expect(result.issues.map((issue) => issue.rule)).toEqual(expect.arrayContaining([
      'css-javascript-import',
      'inline-style-javascript-url',
      'svg-foreign-object',
    ]));
  });
});
