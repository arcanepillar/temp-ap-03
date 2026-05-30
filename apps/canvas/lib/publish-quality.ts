/**
 * @module lib/publish-quality
 * Server-side sanity checks for compiled Canvas publish output.
 *
 * The editor-side checklist owns detailed UX feedback because it can point to
 * live GrapesJS components. These checks are intentionally narrower: they catch
 * publish-blocking states that must never reach BigCommerce even if a client
 * skips or bypasses the browser checklist.
 */
import { JSDOM } from 'jsdom';

export interface PublishQualityError {
    code: string;
    message: string;
}

/** Validates the minimum publish invariants that the server can derive from HTML. */
export function validateCompiledPublishHtml(html: string): PublishQualityError[] {
    const errors: PublishQualityError[] = [];
    const dom = new JSDOM(`<body>${html}</body>`);
    const body = dom.window.document.body;

    if (!body.textContent?.trim() && body.children.length === 0) {
        errors.push({
            code: 'empty_page',
            message: 'Add at least one block before publishing.',
        });
    }

    if ([...body.querySelectorAll('[data-ap-product]')].some((element) => !element.getAttribute('data-ap-product-id')?.trim())) {
        errors.push({
            code: 'missing_product_id',
            message: 'Choose a BigCommerce product before publishing product cards.',
        });
    }

    if ([...body.querySelectorAll('[data-ap-product-grid]')].some((element) => !element.getAttribute('data-ap-product-ids')?.trim())) {
        errors.push({
            code: 'missing_product_ids',
            message: 'Choose BigCommerce products before publishing product grids.',
        });
    }

    for (const selector of ['[data-ap-category-ids]', '[data-ap-brand-ids]']) {
        const empty = [...body.querySelectorAll(selector)]
            .some((element) => !element.getAttribute(selector.slice(1, -1))?.trim());
        if (empty) {
            errors.push({
                code: selector.includes('category') ? 'missing_category_ids' : 'missing_brand_ids',
                message: selector.includes('category')
                    ? 'Choose BigCommerce categories before publishing category tiles.'
                    : 'Choose BigCommerce brands before publishing brand strips.',
            });
        }
    }

    return errors;
}
