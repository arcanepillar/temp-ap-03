/**
 * @module client/components/editor/page-quality
 * Client-side publish checklist for GrapesJS project content.
 *
 * The checker runs in the editor because it can keep references to GrapesJS
 * components. That lets the checklist select the exact block or element when
 * a merchant clicks an issue.
 */
import type { Component, Editor as GrapesEditor } from 'grapesjs';

export type QualitySeverity = 'error' | 'warning';

export interface QualityIssue {
    id: string;
    severity: QualitySeverity;
    category: 'content' | 'accessibility' | 'links' | 'catalog' | 'performance';
    title: string;
    detail: string;
    component?: Component;
}

export interface QualityMetric {
    id: string;
    label: string;
    score: number;
    detail: string;
}

export interface QualityReport {
    score: number;
    grade: 'excellent' | 'good' | 'needs-work' | 'blocked';
    metrics: QualityMetric[];
    errors: QualityIssue[];
    warnings: QualityIssue[];
    issues: QualityIssue[];
    summary: {
        componentCount: number;
        imageCount: number;
        estimatedHtmlBytes: number;
        interactiveBlockCount: number;
    };
}

export interface QualityReportSnapshot extends Omit<QualityReport, 'errors' | 'warnings' | 'issues'> {
    errors: Array<Omit<QualityIssue, 'component'>>;
    warnings: Array<Omit<QualityIssue, 'component'>>;
    issues: Array<Omit<QualityIssue, 'component'>>;
    generatedAt: string;
}

const PLACEHOLDER_TEXT = [
    'Your headline here',
    'Feature headline',
    'Supporting text that explains your value proposition clearly and concisely.',
    'Start typing your content here.',
    'Describe the feature or benefit here.',
    'Product Name',
    'Caption (optional)',
    'Click here',
];

const LARGE_DATA_IMAGE_BYTES = 100_000;
const LARGE_PAGE_HTML_BYTES = 250_000;

const INTERACTIVE_ATTRIBUTES = [
    'data-ap-countdown',
    'data-ap-accordion',
    'data-ap-tabs',
    'data-ap-announcement',
];

const WEAK_LINK_TEXT = new Set([
    'click here',
    'here',
    'read more',
    'learn more',
    'more',
    'view',
    'view all',
]);

interface HeadingRecord {
    level: number;
    component: Component;
    text: string;
}

/** Returns all descendants below a component, including the component itself. */
function flattenComponents(component: Component): Component[] {
    const output: Component[] = [component];
    component.components().forEach((child: Component) => {
        output.push(...flattenComponents(child as Component));
    });
    return output;
}

/** Reads text-like content from a component without depending on DOM mounting. */
function componentText(component: Component): string {
    const content = component.get('content') as string | undefined;
    if (content) return content;
    return component.toHTML().replace(/<[^>]*>/g, ' ');
}

/** Adds one issue to the accumulator with a stable generated id. */
function addIssue(
    issues: QualityIssue[],
    issue: Omit<QualityIssue, 'id'>,
): void {
    issues.push({
        ...issue,
        id: `quality-${issues.length + 1}`,
    });
}

/** Estimates decoded bytes for a data URI without doing browser-only decoding. */
function estimateDataUriBytes(src: string): number {
    const payload = src.split(',', 2)[1] ?? '';
    if (src.includes(';base64,')) {
        return Math.floor((payload.length * 3) / 4);
    }
    return decodeURIComponent(payload).length;
}

function metricScore(issueCount: number, weight: number): number {
    return Math.max(0, 100 - issueCount * weight);
}

function qualityGrade(score: number, hasErrors: boolean): QualityReport['grade'] {
    if (hasErrors) return 'blocked';
    if (score >= 90) return 'excellent';
    if (score >= 75) return 'good';
    return 'needs-work';
}

/** Checks a component tree for common pre-publish content mistakes. */
export function analyzePageQuality(editor: GrapesEditor): QualityReport {
    const wrapper = editor.getWrapper();
    const topLevel = wrapper?.components() ?? [];
    const issues: QualityIssue[] = [];

    if (!wrapper || topLevel.length === 0) {
        addIssue(issues, {
            severity: 'error',
            category: 'content',
            title: 'Page is empty',
            detail: 'Add at least one block before publishing.',
        });
    }

    const components = wrapper
        ? flattenComponents(wrapper).filter((component) => component !== wrapper)
        : [];

    let imageCount = 0;
    let accessibilityWarningCount = 0;
    let catalogErrorCount = 0;
    let linkWarningCount = 0;
    let performanceWarningCount = 0;
    let estimatedHtmlBytes = 0;
    let interactiveBlockCount = 0;
    const headings: HeadingRecord[] = [];

    for (const component of components) {
        const attrs = component.getAttributes();
        const html = component.toHTML();
        const text = componentText(component);
        const tagName = String(component.get('tagName') ?? '').toLowerCase();
        const type = String(component.get('type') ?? '');
        const trimmedText = text.replace(/\s+/g, ' ').trim();
        estimatedHtmlBytes += html.length;
        if (INTERACTIVE_ATTRIBUTES.some((attr) => attrs[attr] !== undefined || html.includes(attr))) {
            interactiveBlockCount += 1;
        }

        const headingMatch = /^h([1-6])$/.exec(tagName);
        if (headingMatch) {
            headings.push({
                level: Number(headingMatch[1]),
                component,
                text: trimmedText,
            });
            if (!trimmedText) {
                accessibilityWarningCount += 1;
                addIssue(issues, {
                    severity: 'warning',
                    category: 'accessibility',
                    title: 'Heading has no text',
                    detail: 'Add descriptive heading text or remove the empty heading.',
                    component,
                });
            }
        }

        const placeholder = PLACEHOLDER_TEXT.find((value) => text.includes(value));
        if (placeholder) {
            addIssue(issues, {
                severity: 'warning',
                category: 'content',
                title: 'Placeholder copy still present',
                detail: `"${placeholder}" appears in this element.`,
                component,
            });
        }

        if (tagName === 'button' && !trimmedText && !attrs['aria-label']) {
            accessibilityWarningCount += 1;
            addIssue(issues, {
                severity: 'warning',
                category: 'accessibility',
                title: 'Button has no accessible label',
                detail: 'Add visible button text or an aria-label so screen readers can describe it.',
                component,
            });
        }

        if (tagName === 'a' || html.startsWith('<a ')) {
            if (!attrs.href || attrs.href === '#') {
                linkWarningCount += 1;
                addIssue(issues, {
                    severity: 'warning',
                    category: 'links',
                    title: 'Link has no destination',
                    detail: 'Set a real URL before publishing.',
                    component,
                });
            }
            if (!trimmedText && !attrs['aria-label']) {
                accessibilityWarningCount += 1;
                addIssue(issues, {
                    severity: 'warning',
                    category: 'accessibility',
                    title: 'Link has no accessible label',
                    detail: 'Add descriptive link text or an aria-label.',
                    component,
                });
            } else if (WEAK_LINK_TEXT.has(trimmedText.toLowerCase())) {
                accessibilityWarningCount += 1;
                addIssue(issues, {
                    severity: 'warning',
                    category: 'accessibility',
                    title: 'Link text is too generic',
                    detail: 'Use link text that describes the destination, such as "Shop sale products".',
                    component,
                });
            }
        }

        if (tagName === 'img' || type === 'image') {
            imageCount += 1;
            const src = String(attrs.src ?? '');
            const alt = String(attrs.alt ?? '');
            if (!src || src.includes('placehold.co')) {
                addIssue(issues, {
                    severity: 'warning',
                    category: 'content',
                    title: 'Placeholder image',
                    detail: 'Replace the placeholder image with store content.',
                    component,
                });
            }
            if (!alt.trim()) {
                accessibilityWarningCount += 1;
                addIssue(issues, {
                    severity: 'warning',
                    category: 'accessibility',
                    title: 'Image missing alt text',
                    detail: 'Add alt text for accessibility and SEO.',
                    component,
                });
            }
            if (src.startsWith('data:image/') && estimateDataUriBytes(src) > LARGE_DATA_IMAGE_BYTES) {
                performanceWarningCount += 1;
                addIssue(issues, {
                    severity: 'warning',
                    category: 'performance',
                    title: 'Large embedded image',
                    detail: 'Upload this image to the media library so the page stays lightweight.',
                    component,
                });
            }
        }

        if (attrs['data-ap-product'] !== undefined && !attrs['data-ap-product-id']) {
            catalogErrorCount += 1;
            addIssue(issues, {
                severity: 'error',
                category: 'catalog',
                title: 'Product card has no product',
                detail: 'Choose a BigCommerce product before publishing.',
                component,
            });
        }

        if (attrs['data-ap-product-grid'] !== undefined && !attrs['data-ap-product-ids']) {
            catalogErrorCount += 1;
            addIssue(issues, {
                severity: 'error',
                category: 'catalog',
                title: 'Product grid has no products',
                detail: 'Choose one or more BigCommerce products before publishing.',
                component,
            });
        }

        if (attrs['data-ap-category-ids'] !== undefined && !attrs['data-ap-category-ids']) {
            catalogErrorCount += 1;
            addIssue(issues, {
                severity: 'error',
                category: 'catalog',
                title: 'Category tiles have no categories',
                detail: 'Choose one or more BigCommerce categories before publishing.',
                component,
            });
        }

        if (attrs['data-ap-brand-ids'] !== undefined && !attrs['data-ap-brand-ids']) {
            catalogErrorCount += 1;
            addIssue(issues, {
                severity: 'error',
                category: 'catalog',
                title: 'Brand strip has no brands',
                detail: 'Choose one or more BigCommerce brands before publishing.',
                component,
            });
        }

        // Category Showcase uses a singular attribute; check for it explicitly so
        // the multi-select tiles check above doesn't mask a missing single-category pick.
        if (attrs['data-ap-category-id'] !== undefined && !attrs['data-ap-category-id']) {
            catalogErrorCount += 1;
            addIssue(issues, {
                severity: 'error',
                category: 'catalog',
                title: 'Category showcase has no category',
                detail: 'Choose a BigCommerce category before publishing.',
                component,
            });
        }
    }

    const h1Headings = headings.filter((heading) => heading.level === 1);
    if (components.length > 0 && h1Headings.length === 0) {
        accessibilityWarningCount += 1;
        addIssue(issues, {
            severity: 'warning',
            category: 'accessibility',
            title: 'Page has no H1 heading',
            detail: 'Add one clear H1 so shoppers and search engines understand the page topic.',
        });
    }
    if (h1Headings.length > 1) {
        accessibilityWarningCount += 1;
        addIssue(issues, {
            severity: 'warning',
            category: 'accessibility',
            title: 'Page has multiple H1 headings',
            detail: 'Keep one primary H1 and use lower-level headings for sections.',
            component: h1Headings[1]?.component,
        });
    }

    for (let index = 1; index < headings.length; index += 1) {
        const previous = headings[index - 1]!;
        const current = headings[index]!;
        if (current.level > previous.level + 1) {
            accessibilityWarningCount += 1;
            addIssue(issues, {
                severity: 'warning',
                category: 'accessibility',
                title: 'Heading level is skipped',
                detail: `${previous.text || `H${previous.level}`} is followed by H${current.level}. Use the next heading level in order.`,
                component: current.component,
            });
        }
    }

    if (estimatedHtmlBytes > LARGE_PAGE_HTML_BYTES) {
        performanceWarningCount += 1;
        addIssue(issues, {
            severity: 'warning',
            category: 'performance',
            title: 'Large page output',
            detail: 'This page is heavy. Consider splitting long content or reducing embedded media.',
        });
    }

    const errors = issues.filter((issue) => issue.severity === 'error');
    const warnings = issues.filter((issue) => issue.severity === 'warning');
    const contentWarnings = issues.filter((issue) => issue.category === 'content').length;
    const metrics: QualityMetric[] = [
        {
            id: 'content',
            label: 'Content',
            score: metricScore(contentWarnings, 12),
            detail: contentWarnings === 0 ? 'No placeholder content detected' : `${contentWarnings} content item${contentWarnings === 1 ? '' : 's'} need review`,
        },
        {
            id: 'accessibility',
            label: 'Accessibility',
            score: metricScore(accessibilityWarningCount, 14),
            detail: accessibilityWarningCount === 0 ? 'No accessibility warnings detected' : `${accessibilityWarningCount} accessibility warning${accessibilityWarningCount === 1 ? '' : 's'} found`,
        },
        {
            id: 'links',
            label: 'Links',
            score: metricScore(linkWarningCount, 20),
            detail: linkWarningCount === 0 ? 'No empty links detected' : `${linkWarningCount} link${linkWarningCount === 1 ? '' : 's'} need destinations`,
        },
        {
            id: 'catalog',
            label: 'Catalog',
            score: metricScore(catalogErrorCount, 35),
            detail: catalogErrorCount === 0 ? 'BigCommerce blocks are connected' : `${catalogErrorCount} catalog block${catalogErrorCount === 1 ? '' : 's'} need selections`,
        },
        {
            id: 'performance',
            label: 'Performance',
            score: metricScore(performanceWarningCount, 18),
            detail: performanceWarningCount === 0 ? 'No large inline media detected' : `${performanceWarningCount} performance warning${performanceWarningCount === 1 ? '' : 's'} found`,
        },
    ];
    const score = errors.length > 0
        ? Math.min(69, Math.round(metrics.reduce((sum, metric) => sum + metric.score, 0) / metrics.length))
        : Math.round(metrics.reduce((sum, metric) => sum + metric.score, 0) / metrics.length);

    return {
        score,
        grade: qualityGrade(score, errors.length > 0),
        metrics,
        errors,
        warnings,
        issues,
        summary: {
            componentCount: components.length,
            imageCount,
            estimatedHtmlBytes,
            interactiveBlockCount,
        },
    };
}

/** Removes GrapesJS component references so the report can be persisted as JSON. */
export function toQualityReportSnapshot(report: QualityReport): QualityReportSnapshot {
    const stripComponent = ({ component: _component, ...issue }: QualityIssue) => issue;
    return {
        score: report.score,
        grade: report.grade,
        metrics: report.metrics,
        errors: report.errors.map(stripComponent),
        warnings: report.warnings.map(stripComponent),
        issues: report.issues.map(stripComponent),
        summary: report.summary,
        generatedAt: new Date().toISOString(),
    };
}
