import { describe, expect, it } from 'vitest';
import { buildResponsiveStyleCss, decodeResponsiveStyleMap, encodeResponsiveStyleMap, usesResponsiveStyles, withResponsiveStyleCss } from '../responsive-styles';

describe('Canvas responsive style helpers', () => {
  it('encodes and decodes safe responsive style maps', () => {
    const encoded = encodeResponsiveStyleMap({
      'font-size': '14px',
      'padding-top': '12px',
    });

    expect(decodeResponsiveStyleMap(encoded)).toEqual({
      'font-size': '14px',
      'padding-top': '12px',
    });
  });

  it('ignores malformed, unsafe, and unsupported style values', () => {
    expect(decodeResponsiveStyleMap('%')).toEqual({});
    expect(decodeResponsiveStyleMap(encodeResponsiveStyleMap({
      'background-image': 'url(/hero.jpg)',
      color: 'expression(alert(1))',
      width: '100%',
    }))).toEqual({ width: '100%' });
  });

  it('builds media-query CSS from encoded data attributes', () => {
    const tablet = encodeResponsiveStyleMap({ 'font-size': '18px' });
    const mobile = encodeResponsiveStyleMap({ 'font-size': '14px', 'padding-top': '8px' });
    const html = `<section data-ap-style-id="hero" data-ap-style-tablet="${tablet}" data-ap-style-mobile="${mobile}">Hero</section>`;

    expect(usesResponsiveStyles(html)).toBe(true);
    expect(buildResponsiveStyleCss(html)).toContain('@media (min-width: 481px) and (max-width: 992px)');
    expect(buildResponsiveStyleCss(html)).toContain('[data-ap-style-id="hero"]');
    expect(buildResponsiveStyleCss(html)).toContain('font-size: 14px;');
    expect(withResponsiveStyleCss(html, '.hero{}')).toContain('.hero{}');
  });

  it('leaves CSS unchanged when responsive style metadata is absent', () => {
    expect(usesResponsiveStyles('<section>Hero</section>')).toBe(false);
    expect(withResponsiveStyleCss('<section>Hero</section>', '.hero{}')).toBe('.hero{}');
  });
});
