import { describe, expect, it } from 'vitest';
import type { Component, Editor as GrapesEditor } from 'grapesjs';
import { analyzePageQuality, toQualityReportSnapshot } from '../page-quality';

function component({
    attrs = {},
    children = [],
    content,
    html,
    tagName = 'div',
    type = '',
}: {
    attrs?: Record<string, string>;
    children?: Component[];
    content?: string;
    html?: string;
    tagName?: string;
    type?: string;
}): Component {
    return {
        components: () => children,
        get: (key: string) => {
            if (key === 'content') return content;
            if (key === 'tagName') return tagName;
            if (key === 'type') return type;
            return undefined;
        },
        getAttributes: () => attrs,
        toHTML: () => html ?? content ?? `<${tagName}>content</${tagName}>`,
    } as unknown as Component;
}

function editorWith(children: Component[]): GrapesEditor {
    const wrapper = component({ children });
    return {
        getWrapper: () => wrapper,
    } as unknown as GrapesEditor;
}

describe('analyzePageQuality', () => {
    it('returns a blocking report for an empty page', () => {
        const report = analyzePageQuality(editorWith([]));
        expect(report.grade).toBe('blocked');
        expect(report.errors).toContainEqual(expect.objectContaining({ title: 'Page is empty' }));
    });

    it('scores content, link, accessibility, catalog, and performance warnings', () => {
        const largeDataImage = `data:image/png;base64,${'a'.repeat(140_000)}`;
        const report = analyzePageQuality(editorWith([
            component({ tagName: 'h1', content: 'Landing page' }),
            component({ content: 'Your headline here' }),
            component({ tagName: 'a', attrs: { href: '#' }, html: '<a href="#">Click</a>' }),
            component({ tagName: 'img', attrs: { src: largeDataImage, alt: '' }, type: 'image' }),
            component({ attrs: { 'data-ap-product': '' }, html: '<div data-ap-product></div>' }),
            component({ attrs: { 'data-ap-countdown': '' }, html: '<div data-ap-countdown></div>' }),
        ]));

        expect(report.grade).toBe('blocked');
        expect(report.summary.imageCount).toBe(1);
        expect(report.summary.interactiveBlockCount).toBe(1);
        expect(report.errors).toContainEqual(expect.objectContaining({ category: 'catalog' }));
        expect(report.warnings).toEqual(expect.arrayContaining([
            expect.objectContaining({ category: 'content' }),
            expect.objectContaining({ category: 'links' }),
            expect.objectContaining({ category: 'accessibility' }),
            expect.objectContaining({ category: 'performance' }),
        ]));
    });

    it('flags heading hierarchy and accessible-label issues', () => {
        const report = analyzePageQuality(editorWith([
            component({ tagName: 'h2', content: 'Feature group' }),
            component({ tagName: 'h4', content: 'Skipped section' }),
            component({ tagName: 'a', attrs: { href: '/sale' }, content: 'Click here' }),
            component({ tagName: 'button', content: '', html: '<button><svg></svg></button>' }),
        ]));

        expect(report.warnings).toEqual(expect.arrayContaining([
            expect.objectContaining({ title: 'Page has no H1 heading' }),
            expect.objectContaining({ title: 'Heading level is skipped' }),
            expect.objectContaining({ title: 'Link text is too generic' }),
            expect.objectContaining({ title: 'Button has no accessible label' }),
        ]));
        expect(report.metrics.find((metric) => metric.id === 'accessibility')?.score).toBeLessThan(100);
    });

    it('creates JSON-safe snapshots without component references', () => {
        const report = analyzePageQuality(editorWith([
            component({ content: 'Your headline here' }),
        ]));
        const snapshot = toQualityReportSnapshot(report);
        expect(snapshot.generatedAt).toEqual(expect.any(String));
        expect(snapshot.issues[0]).not.toHaveProperty('component');
    });
});
