import { describe, expect, it } from 'vitest';
import { encodeResponsiveStyleMap } from '@arcane/canvas-editor';
import { assemblePublishPayload } from '../publish';

describe('Canvas V2 publish assembly', () => {
  it('wraps compiled output in a target-aware marker', () => {
    const payload = assemblePublishPayload({
      compiled: { css: '.hero{}', html: '<section class="hero">Hi</section>', projectData: {} },
      projectId: 'proj_1',
      revision: 1,
      targetKind: 'product',
    });

    expect(payload.fieldName).toBe('description');
    expect(payload.scopeMode).toBe('storewide');
    expect(payload.markerHtml).toContain('targetKind="product"');
    expect(payload.quality.score).toBe(100);
  });

  it('includes responsive visibility CSS only when compiled output uses Canvas visibility flags', () => {
    const payload = assemblePublishPayload({
      compiled: { css: '.hero{}', html: '<section data-ap-hide-mobile="true">Hi</section>', projectData: {} },
      projectId: 'proj_1',
      revision: 1,
      targetKind: 'content_page',
    });

    expect(payload.markerHtml).toContain('data-ap-hide-mobile="true"');
    expect(payload.markerHtml).toContain('[data-ap-hide-mobile="true"]');
  });

  it('includes responsive style CSS only when compiled output uses Canvas style metadata', () => {
    const payload = assemblePublishPayload({
      compiled: {
        css: '.hero{font-size:20px;}',
        html: `<section data-ap-style-id="hero" data-ap-style-mobile="${encodeResponsiveStyleMap({ 'font-size': '14px' })}">Hi</section>`,
        projectData: {},
      },
      projectId: 'proj_1',
      revision: 1,
      targetKind: 'content_page',
    });

    expect(payload.markerHtml).toContain('@media (max-width: 480px)');
    expect(payload.markerHtml).toContain('[data-ap-style-id="hero"]');
    expect(payload.markerHtml).toContain('font-size: 14px;');
  });

  it('includes Canvas-owned block CSS only when compiled output uses first-party blocks', () => {
    const payload = assemblePublishPayload({
      compiled: {
        css: '.hero{}',
        html: '<section class="canvas-slider"><div class="canvas-slider__track"><article class="canvas-slider__slide">One</article></div></section>',
        projectData: {},
      },
      projectId: 'proj_1',
      revision: 1,
      targetKind: 'content_page',
    });

    expect(payload.markerHtml).toContain('.canvas-slider__track');
    expect(payload.markerHtml).toContain('scroll-snap-type');
  });

  it('includes merchant font stylesheet links when settings provide brand fonts', () => {
    const payload = assemblePublishPayload({
      compiled: { css: '.hero{font-family:"Montserrat";}', html: '<section class="hero">Hi</section>', projectData: {} },
      fonts: [{ family: 'Montserrat', stylesheetUrl: 'https://fonts.googleapis.com/css2?family=Montserrat:wght@400;700&display=swap' }],
      projectId: 'proj_1',
      revision: 1,
      targetKind: 'content_page',
    });

    expect(payload.markerHtml).toContain('rel="stylesheet"');
    expect(payload.markerHtml).toContain('data-ap-font="Montserrat"');
    expect(payload.markerHtml).toContain('https://fonts.googleapis.com/css2?family=Montserrat:wght@400;700&amp;display=swap');
  });

  it('rejects unsafe publish output before marker assembly', () => {
    expect(() => assemblePublishPayload({
      compiled: { css: '', html: '<a href="javascript:alert(1)">Bad</a>', projectData: {} },
      projectId: 'proj_1',
      revision: 1,
      targetKind: 'content_page',
    })).toThrow('JavaScript URLs are not allowed.');
  });
});
