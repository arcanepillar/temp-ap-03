import { describe, expect, it } from 'vitest';
import {
    buildDesignTokenCss,
    defaultDesignTokens,
    normalizeDesignTokens,
} from '../design-tokens';

describe('design tokens', () => {
    it('uses brand settings as defaults for primary color and fonts', () => {
        const tokens = defaultDesignTokens('#123456', 'Georgia, serif');
        expect(tokens.colors.primary).toBe('#123456');
        expect(tokens.typography.headingFont).toBe('Georgia, serif');
        expect(tokens.typography.bodyFont).toBe('Georgia, serif');
    });

    it('normalizes partial token JSON with safe fallbacks', () => {
        const tokens = normalizeDesignTokens({
            colors: { primary: '#111111', secondary: 'javascript:bad' },
            typography: { headingFont: 'Inter, sans-serif', bodyFont: 'Bad;font' },
            layout: { sectionPadding: '72px', contentWidth: 'alert(1)', radius: '12px' },
        }, '#6366f1', 'Roboto, sans-serif');

        expect(tokens.colors.primary).toBe('#111111');
        expect(tokens.colors.secondary).toBe('#0f172a');
        expect(tokens.typography.headingFont).toBe('Inter, sans-serif');
        expect(tokens.typography.bodyFont).toBe('Roboto, sans-serif');
        expect(tokens.layout.sectionPadding).toBe('72px');
        expect(tokens.layout.contentWidth).toBe('1120px');
        expect(tokens.layout.radius).toBe('12px');
    });

    it('builds Canvas-scoped CSS variables for publish and preview', () => {
        const css = buildDesignTokenCss(defaultDesignTokens('#6366f1', 'Inter, sans-serif'));
        expect(css).toContain('.ap-page');
        expect(css).toContain('--ap-color-primary: #6366f1');
        expect(css).toContain('--brand-color: #6366f1');
        expect(css).toContain('--brand-font: Inter, sans-serif');
    });
});
