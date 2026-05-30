import { describe, it, expect } from 'vitest';
import {
    parseMarker,
    buildMarker,
    spliceMarker,
    computeChecksum,
    verifyChecksum,
    isMarkerCurrent,
    extractPublishedMarkerContent,
    needsRuntimeScript,
} from '../marker';

// Minimal valid marker built with known values — used as a fixture across tests.
const FIXTURE_HTML = '<div class="ap-page"><p>Hello</p></div>';
const FIXTURE_CSS = 'p { color: red; }';
const FIXTURE_RUNTIME = 'https://cdn.example.com/ap-editor-v1.js';

function buildFixture(overrides: Partial<Parameters<typeof buildMarker>[0]> = {}) {
    return buildMarker({
        projectId: 'proj_abc123',
        revision: 4,
        compiledHtml: FIXTURE_HTML,
        compiledCss: FIXTURE_CSS,
        runtimeScriptUrl: FIXTURE_RUNTIME,
        ...overrides,
    });
}

describe('computeChecksum', () => {
    it('returns a sha256: prefixed hex string', () => {
        const cs = computeChecksum('hello');
        expect(cs).toMatch(/^sha256:[a-f0-9]{64}$/);
    });

    it('is deterministic for the same input', () => {
        expect(computeChecksum('abc')).toBe(computeChecksum('abc'));
    });

    it('changes when content changes', () => {
        expect(computeChecksum('abc')).not.toBe(computeChecksum('xyz'));
    });
});

describe('verifyChecksum', () => {
    it('returns true when checksum matches', () => {
        const content = 'some managed section content';
        const cs = computeChecksum(content);
        expect(verifyChecksum(content, cs)).toBe(true);
    });

    it('returns false when content differs from stored checksum', () => {
        const cs = computeChecksum('original content');
        expect(verifyChecksum('tampered content', cs)).toBe(false);
    });

    it('returns false for a blank checksum', () => {
        expect(verifyChecksum('any content', '')).toBe(false);
    });
});

describe('isMarkerCurrent', () => {
    it('uses the embedded checksum by default', () => {
        const marker = buildFixture();
        const parsed = parseMarker(marker)!;

        expect(isMarkerCurrent(parsed)).toBe(true);
    });

    it('can compare against the database checksum when the embedded checksum is stale', () => {
        const marker = buildFixture();
        const parsed = parseMarker(marker)!;
        const normalized = {
            ...parsed,
            attrs: { ...parsed.attrs, checksum: 'sha256:stale' },
        };

        expect(isMarkerCurrent(normalized, computeChecksum(parsed.managedSection))).toBe(true);
        expect(isMarkerCurrent(normalized)).toBe(false);
    });
});

describe('extractPublishedMarkerContent', () => {
    it('extracts editable HTML and CSS from the live marker', () => {
        const marker = buildFixture({
            compiledHtml: '<section><h1>Published</h1></section>',
            compiledCss: '.hero { color: red; }',
        });
        const parsed = parseMarker(marker)!;

        expect(extractPublishedMarkerContent(parsed)).toEqual({
            html: '<section><h1>Published</h1></section>',
            css: '.hero { color: red; }',
        });
    });
});

describe('buildMarker', () => {
    it('wraps output in ap-editor:start and ap-editor:end comments', () => {
        const marker = buildFixture();
        expect(marker).toMatch(/<!--\s*ap-editor:start /);
        expect(marker).toContain('<!-- ap-editor:end -->');
    });

    it('embeds projectId and revision in the start comment', () => {
        const marker = buildFixture({ projectId: 'proj_xyz', revision: 7 });
        expect(marker).toContain('projectId="proj_xyz"');
        expect(marker).toContain('revision="7"');
    });

    it('embeds a sha256 checksum in the start comment', () => {
        const marker = buildFixture();
        expect(marker).toMatch(/checksum="sha256:[a-f0-9]{64}"/);
    });

    it('wraps compiled HTML in .ap-page div', () => {
        const marker = buildFixture({ compiledHtml: '<p>Test</p>' });
        expect(marker).toContain('<div class="ap-page"><p>Test</p></div>');
    });

    it('includes compiled CSS in a <style> tag', () => {
        const marker = buildFixture({ compiledCss: 'body { margin: 0; }' });
        expect(marker).toContain('<style>.ap-page{box-sizing:border-box');
        expect(marker).toContain('body { margin: 0; }</style>');
    });

    it('keeps the published reset CSS when compiledCss is whitespace only', () => {
        const marker = buildFixture({ compiledCss: '   ' });
        expect(marker).toContain('<style>.ap-page{box-sizing:border-box');
    });

    it('includes the runtime script tag with defer when interactive blocks are present', () => {
        const marker = buildFixture({
            compiledHtml: '<div data-ap-accordion><button data-ap-trigger>Open</button></div>',
            runtimeScriptUrl: 'https://cdn.example.com/v1.js',
        });
        expect(marker).toContain('src="https://cdn.example.com/v1.js"');
        expect(marker).toContain('defer');
    });

    it('omits the script tag for static pages even when a runtime URL is configured', () => {
        const marker = buildFixture({ runtimeScriptUrl: 'https://cdn.example.com/v1.js' });
        expect(marker).not.toContain('<script');
    });

    it('omits the script tag when runtimeScriptUrl is empty', () => {
        const marker = buildFixture({
            compiledHtml: '<div data-ap-countdown></div>',
            runtimeScriptUrl: '',
        });
        expect(marker).not.toContain('<script');
    });

    it('appends the free-tier badge when includeBadge is true', () => {
        const marker = buildFixture({ includeBadge: true });
        expect(marker).toContain('ap-badge');
        expect(marker).toContain('Built with');
    });

    it('omits the badge when includeBadge is false', () => {
        const marker = buildFixture({ includeBadge: false });
        expect(marker).not.toContain('ap-badge');
    });

    it('omits the badge by default', () => {
        const marker = buildFixture();
        expect(marker).not.toContain('ap-badge');
    });

    it('checksum in start comment matches the managed section content', () => {
        const marker = buildFixture();
        const parsed = parseMarker(marker);
        expect(parsed).not.toBeNull();
        expect(verifyChecksum(parsed!.managedSection, parsed!.attrs.checksum)).toBe(true);
    });
});

describe('needsRuntimeScript', () => {
    it('detects interactive Canvas attributes', () => {
        expect(needsRuntimeScript('<div data-ap-countdown></div>')).toBe(true);
        expect(needsRuntimeScript('<section data-ap-tabs="true"></section>')).toBe(true);
    });

    it('ignores static Canvas output', () => {
        expect(needsRuntimeScript('<section><h1>Hello</h1></section>')).toBe(false);
    });
});

describe('parseMarker', () => {
    it('returns null for a page body with no marker', () => {
        expect(parseMarker('<p>No marker here</p>')).toBeNull();
    });

    it('returns null for an empty string', () => {
        expect(parseMarker('')).toBeNull();
    });

    it('returns null when end marker is missing', () => {
        const broken = '<!-- ap-editor:start projectId="x" revision="1" checksum="sha256:abc" -->content';
        expect(parseMarker(broken)).toBeNull();
    });

    it('parses a valid marker and returns correct attrs', () => {
        const marker = buildFixture({ projectId: 'proj_test', revision: 3 });
        const result = parseMarker(marker);
        expect(result).not.toBeNull();
        expect(result!.attrs.projectId).toBe('proj_test');
        expect(result!.attrs.revision).toBe(3);
        expect(result!.attrs.checksum).toMatch(/^sha256:/);
    });

    it('returns the managed section between the marker comments', () => {
        const marker = buildFixture();
        const result = parseMarker(marker);
        expect(result).not.toBeNull();
        // The managed section should contain the compiled HTML
        expect(result!.managedSection).toContain('ap-page');
        // But must not include the start or end comment themselves
        expect(result!.managedSection).not.toContain('ap-editor:start');
        expect(result!.managedSection).not.toContain('ap-editor:end');
    });

    it('handles a page body with external content before and after the marker', () => {
        const marker = buildFixture({ projectId: 'proj_mid' });
        const pageBody = `<p>Before content</p>\n${marker}\n<p>After content</p>`;
        const result = parseMarker(pageBody);
        expect(result).not.toBeNull();
        expect(result!.attrs.projectId).toBe('proj_mid');
    });

    it('returns null when required attrs are missing from the start comment', () => {
        // Missing checksum
        const broken = '<!-- ap-editor:start projectId="x" revision="1" -->content<!-- ap-editor:end -->';
        expect(parseMarker(broken)).toBeNull();
    });

    it('returns null when revision is not a valid integer', () => {
        const broken = '<!-- ap-editor:start projectId="x" revision="NaN" checksum="sha256:abc" -->content<!-- ap-editor:end -->';
        expect(parseMarker(broken)).toBeNull();
    });
});

describe('spliceMarker', () => {
    it('appends a new marker when the page body has no existing marker', () => {
        const original = '<p>Existing content</p>';
        const newMarker = buildFixture({ projectId: 'proj_new' });
        const result = spliceMarker(original, newMarker);
        expect(result).toContain('<p>Existing content</p>');
        expect(result).toContain('proj_new');
    });

    it('replaces the existing marker in place', () => {
        const first = buildFixture({ projectId: 'proj_v1', revision: 1 });
        const second = buildFixture({ projectId: 'proj_v1', revision: 2 });
        const pageBody = `<p>Before</p>${first}<p>After</p>`;
        const result = spliceMarker(pageBody, second);
        expect(result).toContain('<p>Before</p>');
        expect(result).toContain('<p>After</p>');
        expect(result).toContain('revision="2"');
        expect(result).not.toContain('revision="1"');
    });

    it('preserves content outside the marker exactly', () => {
        const externalBefore = '<div class="bc-system-script"><!-- bc scripts --></div>';
        const externalAfter = '<footer>Store footer</footer>';
        const first = buildFixture({ revision: 1 });
        const pageBody = `${externalBefore}${first}${externalAfter}`;

        const second = buildFixture({ revision: 2 });
        const result = spliceMarker(pageBody, second);

        expect(result.startsWith(externalBefore)).toBe(true);
        expect(result.endsWith(externalAfter)).toBe(true);
    });

    it('round-trips: parse after splice returns updated attrs', () => {
        const first = buildFixture({ revision: 1, projectId: 'proj_rt' });
        const second = buildFixture({ revision: 2, projectId: 'proj_rt' });

        const spliced = spliceMarker(first, second);
        const parsed = parseMarker(spliced);
        expect(parsed!.attrs.revision).toBe(2);
        expect(verifyChecksum(parsed!.managedSection, parsed!.attrs.checksum)).toBe(true);
    });
});

describe('conflict detection (checksum scope)', () => {
    it('does NOT flag a conflict when content outside the marker is changed', () => {
        const marker = buildFixture();
        const pageBodyBefore = `<p>External before</p>${marker}<p>External after</p>`;
        const pageBodyAfter = `<p>CHANGED EXTERNAL</p>${marker}<p>External after</p>`;

        const parsedBefore = parseMarker(pageBodyBefore)!;
        const parsedAfter = parseMarker(pageBodyAfter)!;

        // Managed section is identical in both — no conflict
        expect(parsedBefore.managedSection).toBe(parsedAfter.managedSection);
        expect(verifyChecksum(parsedAfter.managedSection, parsedBefore.attrs.checksum)).toBe(true);
    });

    it('DOES flag a conflict when content inside the marker is changed', () => {
        const marker = buildFixture();
        const parsed = parseMarker(marker)!;
        const storedChecksum = parsed.attrs.checksum;

        // Simulate external edit to the managed section
        const tamperedSection = parsed.managedSection.replace('ap-page', 'ap-page hacked');
        expect(verifyChecksum(tamperedSection, storedChecksum)).toBe(false);
    });
});
