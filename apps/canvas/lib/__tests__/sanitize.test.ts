import { describe, it, expect } from 'vitest';
import { sanitizeCss, sanitizeHtml } from '../sanitize';

// Convenience: run sanitizeHtml against every tier and assert the same result.
function allTiers(html: string) {
    return ['free', 'starter', 'growth', 'pro', 'agency'].map((tier) => ({
        tier,
        result: sanitizeHtml(html, tier),
    }));
}

describe('sanitizeHtml — always-stripped content (all tiers)', () => {
    it('preserves GrapesJS element ids used by generated CSS selectors', () => {
        const html = '<section id="ixw8" class="ap-hero"><h1 id="iabc">Title</h1></section>';
        for (const { result } of allTiers(html)) {
            expect(result).toContain('id="ixw8"');
            expect(result).toContain('id="iabc"');
        }
    });

    it('strips inline <script> tags and their content', () => {
        const html = '<div><script>alert(1)</script><p>Keep this</p></div>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('<script');
            expect(result).not.toContain('alert(1)');
            expect(result).toContain('<p>Keep this</p>');
        }
    });

    it('strips <script> tags with attributes', () => {
        const html = '<script src="evil.js" type="text/javascript">x()</script>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('<script');
        }
    });

    it('strips on* event handlers from attributes', () => {
        const html = '<button onclick="evil()" onmouseover="bad()">Click</button>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('onclick');
            expect(result).not.toContain('onmouseover');
            expect(result).toContain('Click');
        }
    });

    it('strips javascript: protocol from href', () => {
        const html = '<a href="javascript:alert(1)">link</a>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('javascript:');
        }
    });

    it('strips javascript: protocol from src', () => {
        const html = '<img src="javascript:evil()">';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('javascript:');
        }
    });

    it('strips CSS expression() (IE XSS vector)', () => {
        const html = '<div style="width:expression(alert(1))">x</div>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('expression(');
        }
    });

    it('strips <base> tags', () => {
        const html = '<base href="https://evil.com/"><p>content</p>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('<base');
            expect(result).toContain('<p>content</p>');
        }
    });

    it('strips <meta> tags', () => {
        const html = '<meta http-equiv="refresh" content="0;url=evil.com"><p>ok</p>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('<meta');
        }
    });

    it('strips <object> tags', () => {
        const html = '<object data="evil.swf"></object><p>safe</p>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('<object');
        }
    });

    it('strips <form> tags', () => {
        const html = '<form action="https://evil.com/steal"><input name="cc"></form>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('<form');
        }
    });

    it('strips <frame> and <frameset> tags', () => {
        const html = '<frameset><frame src="evil.com"></frameset>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('<frame');
        }
    });

    it('preserves safe HTML structure untouched', () => {
        const html = '<section style="padding:24px"><h1>Hello</h1><p class="lead">World</p></section>';
        for (const { result } of allTiers(html)) {
            expect(result).toBe(html);
        }
    });

    it('preserves data-ap-* attributes used by the Canvas runtime', () => {
        const html = '<div data-ap-countdown data-ap-end="2099-01-01T00:00:00Z">timer</div>';
        for (const { result } of allTiers(html)) {
            expect(result).toContain('data-ap-countdown');
            expect(result).toContain('data-ap-end');
        }
    });

    it('preserves inline styles', () => {
        const html = '<p style="color:#6366f1;font-size:1.25rem">styled</p>';
        for (const { result } of allTiers(html)) {
            expect(result).toContain('style="color:#6366f1;font-size:1.25rem"');
        }
    });

    it('handles empty string without throwing', () => {
        for (const { result } of allTiers('')) {
            expect(result).toBe('');
        }
    });

    it('strips multiline <script> blocks', () => {
        const html = '<p>before</p>\n<script>\nfunction evil() {\n  document.cookie = "stolen";\n}\nevil();\n</script>\n<p>after</p>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('<script');
            expect(result).not.toContain('stolen');
            expect(result).toContain('<p>before</p>');
            expect(result).toContain('<p>after</p>');
        }
    });
});

describe('sanitizeHtml — tier-specific behaviour', () => {
    const detailsHtml = '<details><summary>Toggle</summary><p>Content</p></details>';

    it('strips <details> and <summary> on free tier', () => {
        const result = sanitizeHtml(detailsHtml, 'free');
        expect(result).not.toContain('<details');
        expect(result).not.toContain('<summary');
        // Inner text content is preserved (only the tags are stripped)
        expect(result).toContain('Toggle');
        expect(result).toContain('Content');
    });

    it('strips <details> and <summary> on starter tier', () => {
        const result = sanitizeHtml(detailsHtml, 'starter');
        expect(result).not.toContain('<details');
        expect(result).not.toContain('<summary');
    });

    it('strips <details> and <summary> on growth tier', () => {
        const result = sanitizeHtml(detailsHtml, 'growth');
        expect(result).not.toContain('<details');
    });

    it('preserves <details> and <summary> on pro tier', () => {
        const result = sanitizeHtml(detailsHtml, 'pro');
        expect(result).toContain('<details>');
        expect(result).toContain('<summary>');
    });

    it('preserves <details> and <summary> on agency tier', () => {
        const result = sanitizeHtml(detailsHtml, 'agency');
        expect(result).toContain('<details>');
        expect(result).toContain('<summary>');
    });

    it('still strips <script> on pro tier (tiers never unlock dangerous content)', () => {
        const html = '<script>alert("pro bypass")</script><details><summary>ok</summary></details>';
        const result = sanitizeHtml(html, 'pro');
        expect(result).not.toContain('<script');
        expect(result).not.toContain('alert');
        expect(result).toContain('<details>');
    });

    it('still strips on* handlers on agency tier', () => {
        const html = '<button onclick="steal()" class="btn">Click</button>';
        const result = sanitizeHtml(html, 'agency');
        expect(result).not.toContain('onclick');
        expect(result).toContain('class="btn"');
    });

    it('falls back gracefully for an unknown tier (treats as free)', () => {
        // Unknown tier should strip details/summary same as free
        const result = sanitizeHtml(detailsHtml, 'enterprise_unknown');
        expect(result).not.toContain('<details');
    });
});

describe('sanitizeHtml — XSS edge cases', () => {
    it('handles mixed case script tags', () => {
        const html = '<SCRIPT>alert(1)</SCRIPT>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('alert');
        }
    });

    it('handles onclick with single-quoted value', () => {
        const html = "<div onclick='evil()'>x</div>";
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('onclick');
        }
    });

    it('handles javascript: in mixed case', () => {
        const html = '<a href="JavaScript:alert(1)">link</a>';
        for (const { result } of allTiers(html)) {
            expect(result).not.toContain('JavaScript:');
        }
    });
});

describe('sanitizeHtml — BC product block tier gating', () => {
    const productCardHtml = '<div class="ap-product-card" data-ap-product><img src="x.jpg"/><p>Product</p></div>';
    const productGridHtml = '<div class="ap-product-grid"><div class="ap-product-card">item</div></div>';
    const customHtmlBlock = '<div class="ap-custom-html"><!-- custom --></div>';

    it('strips ap-product-card on free tier', () => {
        expect(sanitizeHtml(productCardHtml, 'free')).not.toContain('ap-product-card');
    });

    it('strips ap-product-card on starter tier', () => {
        expect(sanitizeHtml(productCardHtml, 'starter')).not.toContain('ap-product-card');
    });

    it('preserves ap-product-card on growth tier', () => {
        expect(sanitizeHtml(productCardHtml, 'growth')).toContain('ap-product-card');
    });

    it('preserves ap-product-card on pro tier', () => {
        expect(sanitizeHtml(productCardHtml, 'pro')).toContain('ap-product-card');
    });

    it('preserves ap-product-card on agency tier', () => {
        expect(sanitizeHtml(productCardHtml, 'agency')).toContain('ap-product-card');
    });

    it('strips ap-product-grid on free tier', () => {
        expect(sanitizeHtml(productGridHtml, 'free')).not.toContain('ap-product-grid');
    });

    it('strips ap-custom-html on free tier', () => {
        expect(sanitizeHtml(customHtmlBlock, 'free')).not.toContain('ap-custom-html');
    });

    it('strips ap-custom-html on growth tier (Pro+ feature)', () => {
        expect(sanitizeHtml(customHtmlBlock, 'growth')).not.toContain('ap-custom-html');
    });

    it('preserves ap-custom-html on pro tier', () => {
        expect(sanitizeHtml(customHtmlBlock, 'pro')).toContain('ap-custom-html');
    });

    it('preserves unrelated blocks when stripping BC product blocks', () => {
        const html = '<section class="ap-hero"><h1>Hello</h1></section>' + productCardHtml;
        const result = sanitizeHtml(html, 'free');
        expect(result).toContain('ap-hero');
        expect(result).not.toContain('ap-product-card');
    });

    it('strips all BC product block variants on starter tier', () => {
        const classes = ['ap-product-card', 'ap-product-grid', 'ap-category-tiles', 'ap-brand-strip', 'ap-product-badges'];
        for (const cls of classes) {
            const html = `<div class="${cls}">content</div>`;
            expect(sanitizeHtml(html, 'starter')).not.toContain(cls);
        }
    });
});

describe('sanitizeCss — class selector safety', () => {
    it('preserves Canvas generated class rules', () => {
        const result = sanitizeCss('.ap-c-primary-button-a1b2c3{color:#fff;background:#111}');
        expect(result).toContain('.ap-c-primary-button-a1b2c3');
        expect(result).toContain('color:#fff');
    });

    it('preserves built-in Canvas ap-* class rules', () => {
        const result = sanitizeCss('.ap-hero .ap-btn{border-radius:8px}');
        expect(result).toContain('.ap-hero .ap-btn');
        expect(result).toContain('border-radius:8px');
    });

    it('strips rules targeting arbitrary storefront classes', () => {
        const result = sanitizeCss('.footer{display:none}.ap-c-safe-a1b2c3{color:red}');
        expect(result).not.toContain('.footer');
        expect(result).toContain('.ap-c-safe-a1b2c3');
    });

    it('strips ID-targeted rules so published styles remain class-based', () => {
        const result = sanitizeCss('#iabc123{color:red}.ap-c-safe-a1b2c3{color:blue}');
        expect(result).not.toContain('#iabc123');
        expect(result).toContain('.ap-c-safe-a1b2c3');
    });

    it('still strips active CSS vectors from allowed classes', () => {
        const result = sanitizeCss('.ap-c-safe-a1b2c3{background:url(javascript:alert(1));color:red}');
        expect(result).not.toContain('javascript:');
        expect(result).toContain('color:red');
    });
});
