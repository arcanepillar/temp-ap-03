import { describe, expect, it } from 'vitest';
import { validateCompiledPublishHtml } from '../publish-quality';

describe('validateCompiledPublishHtml', () => {
    it('blocks empty publish output', () => {
        const errors = validateCompiledPublishHtml('   ');
        expect(errors).toContainEqual(expect.objectContaining({ code: 'empty_page' }));
    });

    it('blocks BigCommerce product cards without a selected product id', () => {
        const errors = validateCompiledPublishHtml('<div data-ap-product></div>');
        expect(errors).toContainEqual(expect.objectContaining({ code: 'missing_product_id' }));
    });

    it('blocks empty product grid, category, and brand selections', () => {
        const errors = validateCompiledPublishHtml(
            '<div data-ap-product-grid data-ap-product-ids=""></div>' +
            '<div data-ap-category-ids=""></div>' +
            '<div data-ap-brand-ids=""></div>',
        );
        expect(errors.map((error) => error.code)).toEqual([
            'missing_product_ids',
            'missing_category_ids',
            'missing_brand_ids',
        ]);
    });

    it('accepts connected catalog blocks and normal static content', () => {
        const errors = validateCompiledPublishHtml(
            '<section><h1>Sale</h1></section>' +
            '<div data-ap-product data-ap-product-id="123"></div>' +
            '<div data-ap-product-grid data-ap-product-ids="1,2"></div>' +
            '<div data-ap-category-ids="7"></div>' +
            '<div data-ap-brand-ids="4"></div>',
        );
        expect(errors).toEqual([]);
    });
});
