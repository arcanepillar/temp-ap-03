import { describe, expect, it } from 'vitest';
import { RESPONSIVE_VISIBILITY_CSS, usesResponsiveVisibility, withResponsiveVisibilityCss } from '../responsive-visibility';

describe('Canvas responsive visibility', () => {
  it('detects visibility attributes and prepends CSS only when needed', () => {
    expect(usesResponsiveVisibility('<section></section>')).toBe(false);
    expect(usesResponsiveVisibility('<section data-ap-hide-mobile="true"></section>')).toBe(true);
    expect(withResponsiveVisibilityCss('<section></section>', '.hero{}')).toBe('.hero{}');
    expect(withResponsiveVisibilityCss('<section data-ap-hide-tablet="true"></section>', '.hero{}')).toContain(RESPONSIVE_VISIBILITY_CSS);
  });
});
