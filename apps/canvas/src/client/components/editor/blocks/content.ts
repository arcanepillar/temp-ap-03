/**
 * @module client/blocks/content
 * General-purpose content blocks available on all Canvas tiers.
 *
 * Each block exports a GrapesJS block definition object. Blocks use CSS class
 * rules (injected via the `styles` key on the block content object) rather than
 * inline `style` attributes. This means two instances of the same block share
 * the same CSS rule and merchants can style them consistently — or override one
 * individually using the `ap-c-*` generated class system.
 *
 * Typed components (image, gallery, video, map, form-embed) keep their
 * model defaults inline since GrapesJS component defaults aren't block-level CSS.
 *
 * Interactive blocks (tabs, accordion/FAQ) emit `data-ap-*` attributes consumed
 * by the shared Canvas runtime JS file hosted on R2/Cloudflare CDN.
 *
 * Custom HTML block is defined here but gated to Pro+ in BlockPanel.tsx.
 */
import type { Editor, Component } from 'grapesjs';
import {
    THUMB_HERO, THUMB_SPLIT, THUMB_RICH_TEXT, THUMB_IMAGE, THUMB_GALLERY,
    THUMB_VIDEO, THUMB_BUTTON, THUMB_COLUMNS, THUMB_TABS, THUMB_ICON_GRID,
    THUMB_DIVIDER, THUMB_MAP, THUMB_FORM_EMBED, THUMB_CUSTOM_HTML,
} from './thumbnails';

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Parses a plain YouTube or Vimeo URL and returns the embed src.
 * Returns the input unchanged if it already looks like an embed URL or is
 * something else entirely (custom video host).
 */
function toEmbedUrl(url: string): string {
    const ytWatch = /(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/;
    const ytMatch = ytWatch.exec(url);
    if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`;

    const vimeoMatch = /vimeo\.com\/(\d+)/.exec(url);
    if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}`;

    return url;
}

/**
 * Builds a Google Maps embed URL from either a place name/address or an
 * existing Maps embed URL.
 */
function toMapsEmbedUrl(addressOrUrl: string): string {
    if (addressOrUrl.includes('google.com/maps/embed')) return addressOrUrl;
    return `https://www.google.com/maps/embed/v1/place?key=&q=${encodeURIComponent(addressOrUrl)}`;
}

export function registerContentBlocks(editor: Editor) {
    const bm = editor.Blocks;
    const cm = editor.Components;

    // ── Hero ──────────────────────────────────────────────────────────────────
    bm.add('hero', {
        label: 'Hero',
        category: 'Content',
        media: THUMB_HERO,
        content: {
            html: `
<section class="ap-hero">
  <h1 class="ap-hero__heading">Your headline here</h1>
  <p class="ap-hero__subtext">Supporting text that explains your value proposition clearly and concisely.</p>
  <a href="#" class="ap-hero__cta">Get started</a>
</section>`,
            css: `
.ap-hero {
  background: var(--ap-color-secondary, #1e1e2e);
  padding: var(--ap-section-padding, 80px) 24px;
  text-align: center;
  color: #fff;
}
.ap-hero__heading {
  font-size: 2.5rem;
  font-weight: 700;
  margin: 0 0 16px;
  line-height: 1.2;
}
.ap-hero__subtext {
  font-size: 1.1rem;
  color: #a0aec0;
  max-width: 540px;
  margin: 0 auto 32px;
  line-height: 1.6;
}
.ap-hero__cta {
  display: inline-block;
  background: var(--ap-color-primary, #6366f1);
  color: #fff;
  padding: 14px 32px;
  border-radius: var(--ap-radius, 8px);
  text-decoration: none;
  font-weight: 600;
}`,
        },
    });

    // ── Split Section ─────────────────────────────────────────────────────────
    bm.add('split-section', {
        label: 'Split Section',
        category: 'Content',
        media: THUMB_SPLIT,
        content: {
            html: `
<section class="ap-split">
  <div class="ap-split__text">
    <h2 class="ap-split__heading">Feature headline</h2>
    <p class="ap-split__body">Describe the feature or benefit here. Keep it focused on what the customer gains.</p>
    <a href="#" class="ap-split__link">Learn more →</a>
  </div>
  <div class="ap-split__media">Image placeholder</div>
</section>`,
            css: `
.ap-split {
  display: flex;
  gap: 48px;
  align-items: center;
  padding: var(--ap-section-padding, 64px) 24px;
  max-width: var(--ap-content-width, 960px);
  margin: 0 auto;
  flex-wrap: wrap;
}
.ap-split__text {
  flex: 1;
  min-width: 280px;
}
.ap-split__heading {
  font-size: 1.75rem;
  font-weight: 700;
  margin: 0 0 16px;
}
.ap-split__body {
  color: #64748b;
  line-height: 1.7;
}
.ap-split__link {
  display: inline-block;
  margin-top: 24px;
  color: var(--ap-color-primary, #6366f1);
  font-weight: 600;
  text-decoration: none;
}
.ap-split__media {
  flex: 1;
  min-width: 280px;
  background: #f1f5f9;
  border-radius: var(--ap-radius, 12px);
  height: 240px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #94a3b8;
}`,
        },
    });

    // ── Rich Text ─────────────────────────────────────────────────────────────
    bm.add('rich-text', {
        label: 'Rich Text',
        category: 'Content',
        media: THUMB_RICH_TEXT,
        content: {
            html: `<div class="ap-text"><p>Start typing your content here. Use the style panel to adjust fonts, colors, and spacing.</p></div>`,
            css: `
.ap-text {
  max-width: 720px;
  margin: 0 auto;
  padding: 40px 24px;
  line-height: 1.8;
  color: #334155;
}`,
        },
    });

    // ── Image component ────────────────────────────────────────────────────────
    // Registered as a typed component so the right panel shows traits for
    // picking an image from the media library, editing alt text, and adding a link.
    cm.addType('ap-image', {
        isComponent: (el) => el.tagName === 'FIGURE' && el.classList.contains('ap-image'),
        model: {
            defaults: {
                tagName: 'figure',
                classes: ['ap-image'],
                components: [
                    {
                        tagName: 'img',
                        attributes: {
                            src: 'https://placehold.co/800x450',
                            alt: 'Image description',
                            class: 'ap-image__img',
                        },
                    },
                    {
                        tagName: 'figcaption',
                        classes: ['ap-image__caption'],
                        components: [{ type: 'text', content: 'Caption (optional)' }],
                    },
                ],
                styles: `
.ap-image { margin: 0; padding: 24px; }
.ap-image__img { width: 100%; height: 400px; object-fit: cover; object-position: center center; border-radius: var(--ap-radius, 8px); display: block; }
.ap-image__caption { margin-top: 8px; text-align: center; color: #94a3b8; font-size: 0.875rem; }`,
                traits: [
                    {
                        type: 'button',
                        label: 'Image',
                        text: 'Choose from library…',
                        full: true,
                        command: (ed: Editor) => {
                            ed.runCommand('open-assets', {
                                select: (url: string) => {
                                    const selected = ed.getSelected();
                                    const img = selected?.find('img')[0];
                                    if (img) img.addAttributes({ src: url });
                                },
                            });
                        },
                    },
                    { type: 'text', name: 'alt', label: 'Alt text', placeholder: 'Describe the image' },
                    { type: 'text', name: 'link', label: 'Link URL', placeholder: 'https://…' },
                ],
            },
            init(this: Component) {
                this.on('change:traits', () => {
                    const alt = this.getTrait('alt')?.getValue() as string | undefined;
                    const link = this.getTrait('link')?.getValue() as string | undefined;
                    const img = this.find('img')[0];
                    if (img && alt !== undefined) img.addAttributes({ alt });
                    if (link) {
                        const existingA = this.find('a')[0];
                        if (existingA) {
                            existingA.addAttributes({ href: link });
                        } else if (img) {
                            const imgEl = img.toHTML();
                            img.remove();
                            this.components().add(
                                { tagName: 'a', attributes: { href: link, target: '_blank', rel: 'noopener' }, content: imgEl },
                                { at: 0 },
                            );
                        }
                    }
                });
            },
        },
    });

    bm.add('image', {
        label: 'Image',
        category: 'Content',
        media: THUMB_IMAGE,
        content: { type: 'ap-image' },
    });

    // ── Gallery component ──────────────────────────────────────────────────────
    cm.addType('ap-gallery', {
        isComponent: (el) => el.tagName === 'DIV' && el.classList.contains('ap-gallery'),
        model: {
            defaults: {
                tagName: 'div',
                classes: ['ap-gallery'],
                attributes: { 'data-ap-gallery': '' },
                styles: `
.ap-gallery { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; padding: 24px; }
.ap-gallery img { width: 100%; height: 200px; object-fit: cover; border-radius: var(--ap-radius, 8px); cursor: pointer; display: block; }`,
                components: [
                    { tagName: 'img', attributes: { src: 'https://placehold.co/400x300', alt: '' } },
                    { tagName: 'img', attributes: { src: 'https://placehold.co/400x300', alt: '' } },
                    { tagName: 'img', attributes: { src: 'https://placehold.co/400x300', alt: '' } },
                ],
                traits: [
                    {
                        type: 'button',
                        label: false,
                        text: '+ Add image from library',
                        full: true,
                        command: (ed: Editor) => {
                            ed.runCommand('open-assets', {
                                select: (url: string) => {
                                    const selected = ed.getSelected();
                                    if (!selected) return;
                                    selected.append({ tagName: 'img', attributes: { src: url, alt: '' } });
                                },
                            });
                        },
                    },
                    {
                        type: 'select',
                        name: 'columns',
                        label: 'Columns',
                        changeProp: true,
                        options: [
                            { id: '2', label: '2 columns' },
                            { id: '3', label: '3 columns' },
                            { id: '4', label: '4 columns' },
                        ],
                        default: '3',
                    },
                ],
            },
            init(this: Component) {
                this.on('change:columns', () => {
                    const cols = (this.get('columns') as string | undefined) ?? '3';
                    this.addStyle({ 'grid-template-columns': `repeat(${cols},1fr)` });
                });
            },
        },
    });

    bm.add('gallery', {
        label: 'Gallery',
        category: 'Content',
        media: THUMB_GALLERY,
        content: { type: 'ap-gallery' },
    });

    // ── Video component ────────────────────────────────────────────────────────
    cm.addType('ap-video', {
        isComponent: (el) => el.tagName === 'DIV' && el.classList.contains('ap-video'),
        model: {
            defaults: {
                tagName: 'div',
                classes: ['ap-video'],
                styles: `
.ap-video { padding: 24px; max-width: 800px; margin: 0 auto; }
.ap-video__wrapper { position: relative; padding-bottom: 56.25%; height: 0; overflow: hidden; border-radius: var(--ap-radius, 12px); background: #000; }
.ap-video__wrapper iframe { position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: none; }`,
                components: [
                    {
                        tagName: 'div',
                        classes: ['ap-video__wrapper'],
                        components: [
                            {
                                tagName: 'iframe',
                                attributes: {
                                    src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
                                    allowfullscreen: true,
                                    loading: 'lazy',
                                    title: 'Video',
                                },
                            },
                        ],
                    },
                ],
                traits: [
                    {
                        type: 'text',
                        name: 'video-url',
                        label: 'Video URL',
                        placeholder: 'https://www.youtube.com/watch?v=…',
                        changeProp: true,
                    },
                    {
                        type: 'text',
                        name: 'video-title',
                        label: 'Title (accessibility)',
                        placeholder: 'Describe the video',
                        changeProp: true,
                    },
                ],
            },
            init(this: Component) {
                this.on('change:video-url', () => {
                    const raw = (this.get('video-url') as string | undefined) ?? '';
                    if (!raw) return;
                    const embedSrc = toEmbedUrl(raw.trim());
                    const iframe = this.find('iframe')[0];
                    if (iframe) iframe.addAttributes({ src: embedSrc });
                });
                this.on('change:video-title', () => {
                    const title = (this.get('video-title') as string | undefined) ?? '';
                    const iframe = this.find('iframe')[0];
                    if (iframe) iframe.addAttributes({ title });
                });
            },
        },
    });

    bm.add('video', {
        label: 'Video Embed',
        category: 'Content',
        media: THUMB_VIDEO,
        content: { type: 'ap-video' },
    });

    // ── Button ────────────────────────────────────────────────────────────────
    bm.add('button', {
        label: 'Button',
        category: 'Content',
        media: THUMB_BUTTON,
        content: {
            html: `<div class="ap-btn-wrap"><a href="#" class="ap-btn">Click here</a></div>`,
            css: `
.ap-btn-wrap { text-align: center; padding: 16px; }
.ap-btn {
  display: inline-block;
  background: var(--ap-color-primary, #6366f1);
  color: #fff;
  padding: 12px 28px;
  border-radius: var(--ap-radius, 8px);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.95rem;
}`,
        },
    });

    // ── Columns ───────────────────────────────────────────────────────────────
    bm.add('columns-2', {
        label: '2 Columns',
        category: 'Content',
        media: THUMB_COLUMNS,
        content: {
            html: `
<div class="ap-columns ap-columns--2">
  <div class="ap-columns__col">Column 1</div>
  <div class="ap-columns__col">Column 2</div>
</div>`,
            css: `
.ap-columns { display: flex; gap: 24px; padding: 24px; flex-wrap: wrap; }
.ap-columns__col { flex: 1; min-width: 240px; padding: 24px; background: #f8fafc; border-radius: var(--ap-radius, 8px); }`,
        },
    });

    bm.add('columns-3', {
        label: '3 Columns',
        category: 'Content',
        media: THUMB_COLUMNS,
        content: {
            html: `
<div class="ap-columns ap-columns--3">
  <div class="ap-columns__col">Column 1</div>
  <div class="ap-columns__col">Column 2</div>
  <div class="ap-columns__col">Column 3</div>
</div>`,
            css: `
.ap-columns { display: flex; gap: 16px; padding: 24px; flex-wrap: wrap; }
.ap-columns__col { flex: 1; min-width: 180px; padding: 20px; background: #f8fafc; border-radius: var(--ap-radius, 8px); }`,
        },
    });

    // ── Tabs ─────────────────────────────────────────────────────────────────
    // Tabs contains <button> elements — register a component type so GrapesJS
    // doesn't reject the block drop due to button's default droppable:false.
    cm.addType('ap-tabs', {
        isComponent: (el) => el.tagName === 'DIV' && el.classList.contains('ap-tabs'),
        model: { defaults: { draggable: true, droppable: false } },
    });

    bm.add('tabs', {
        label: 'Tabs',
        category: 'Content',
        media: THUMB_TABS,
        content: {
            html: `
<div class="ap-tabs" data-ap-tabs>
  <div class="ap-tabs__nav">
    <button class="ap-tabs__btn ap-tabs__btn--active" data-ap-tab="tab1">Tab 1</button>
    <button class="ap-tabs__btn" data-ap-tab="tab2">Tab 2</button>
    <button class="ap-tabs__btn" data-ap-tab="tab3">Tab 3</button>
  </div>
  <div class="ap-tabs__panel" data-ap-tab-panel="tab1">Content for Tab 1</div>
  <div class="ap-tabs__panel ap-tabs__panel--hidden" data-ap-tab-panel="tab2">Content for Tab 2</div>
  <div class="ap-tabs__panel ap-tabs__panel--hidden" data-ap-tab-panel="tab3">Content for Tab 3</div>
</div>`,
            css: `
.ap-tabs { padding: 24px; }
.ap-tabs__nav { display: flex; border-bottom: 2px solid #e2e8f0; margin-bottom: 16px; }
.ap-tabs__btn { padding: 8px 20px; border: none; background: none; cursor: pointer; font-weight: 600; color: #64748b; }
.ap-tabs__btn--active { color: var(--ap-color-primary, #6366f1); border-bottom: 2px solid var(--ap-color-primary, #6366f1); margin-bottom: -2px; }
.ap-tabs__panel--hidden { display: none; }`,
        },
    });

    // ── Icon Feature Grid ─────────────────────────────────────────────────────
    bm.add('icon-grid', {
        label: 'Icon Feature Grid',
        category: 'Content',
        media: THUMB_ICON_GRID,
        content: {
            html: `
<div class="ap-feature-grid">
  <div class="ap-feature-grid__item">
    <div class="ap-feature-grid__icon">⚡</div>
    <h3 class="ap-feature-grid__title">Fast shipping</h3>
    <p class="ap-feature-grid__body">Order by 2pm for same-day dispatch.</p>
  </div>
  <div class="ap-feature-grid__item">
    <div class="ap-feature-grid__icon">🔒</div>
    <h3 class="ap-feature-grid__title">Secure checkout</h3>
    <p class="ap-feature-grid__body">256-bit SSL encryption on every order.</p>
  </div>
  <div class="ap-feature-grid__item">
    <div class="ap-feature-grid__icon">↩️</div>
    <h3 class="ap-feature-grid__title">Free returns</h3>
    <p class="ap-feature-grid__body">30-day no-questions-asked returns.</p>
  </div>
</div>`,
            css: `
.ap-feature-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 24px;
  padding: 40px 24px;
  max-width: 900px;
  margin: 0 auto;
}
.ap-feature-grid__item { text-align: center; padding: 24px; }
.ap-feature-grid__icon { font-size: 2rem; margin-bottom: 12px; }
.ap-feature-grid__title { margin: 0 0 8px; font-size: 1rem; font-weight: 600; }
.ap-feature-grid__body { margin: 0; color: #64748b; font-size: 0.875rem; }`,
        },
    });

    // ── Divider ───────────────────────────────────────────────────────────────
    bm.add('divider', {
        label: 'Divider',
        category: 'Content',
        media: THUMB_DIVIDER,
        content: {
            html: `<div class="ap-divider"><hr class="ap-divider__line"/></div>`,
            css: `
.ap-divider { padding: 16px 24px; }
.ap-divider__line { border: none; border-top: 1px solid #e2e8f0; }`,
        },
    });

    // ── Map component ──────────────────────────────────────────────────────────
    cm.addType('ap-map', {
        isComponent: (el) => el.tagName === 'DIV' && el.classList.contains('ap-map'),
        model: {
            defaults: {
                tagName: 'div',
                classes: ['ap-map'],
                styles: `
.ap-map { padding: 24px; }
.ap-map__frame { border-radius: var(--ap-radius, 12px); overflow: hidden; height: 400px; }
.ap-map__frame iframe { width: 100%; height: 100%; border: none; display: block; }`,
                components: [
                    {
                        tagName: 'div',
                        classes: ['ap-map__frame'],
                        components: [
                            {
                                tagName: 'iframe',
                                attributes: {
                                    src: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d387191.0360455151!2d-74.30932368524614!3d40.69753996106445!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x89c24fa5d33f083b%3A0xc80b8f06e177fe62!2sNew%20York%2C%20NY%2C%20USA!5e0!3m2!1sen!2s!4v1234567890',
                                    width: '100%',
                                    height: '400',
                                    allowfullscreen: true,
                                    loading: 'lazy',
                                    title: 'Map',
                                },
                            },
                        ],
                    },
                ],
                traits: [
                    {
                        type: 'text',
                        name: 'map-location',
                        label: 'Address or embed URL',
                        placeholder: '123 Main St, New York, NY',
                        changeProp: true,
                    },
                    {
                        type: 'select',
                        name: 'map-height',
                        label: 'Height',
                        changeProp: true,
                        options: [
                            { id: '250px', label: 'Small (250px)' },
                            { id: '400px', label: 'Medium (400px)' },
                            { id: '550px', label: 'Large (550px)' },
                        ],
                        default: '400px',
                    },
                ],
            },
            init(this: Component) {
                this.on('change:map-location', () => {
                    const loc = (this.get('map-location') as string | undefined) ?? '';
                    if (!loc.trim()) return;
                    const src = toMapsEmbedUrl(loc.trim());
                    const iframe = this.find('iframe')[0];
                    if (iframe) iframe.addAttributes({ src });
                });
                this.on('change:map-height', () => {
                    const h = (this.get('map-height') as string | undefined) ?? '400px';
                    const wrapper = this.find('.ap-map__frame')[0];
                    if (wrapper) wrapper.addStyle({ height: h });
                    const iframe = this.find('iframe')[0];
                    if (iframe) iframe.addAttributes({ height: h.replace('px', '') });
                });
            },
        },
    });

    bm.add('map-embed', {
        label: 'Map',
        category: 'Content',
        media: THUMB_MAP,
        content: { type: 'ap-map' },
    });

    // ── Form embed block ───────────────────────────────────────────────────────
    cm.addType('ap-form-embed', {
        isComponent: (el) => el.tagName === 'DIV' && el.classList.contains('ap-form-embed'),
        model: {
            defaults: {
                tagName: 'div',
                classes: ['ap-form-embed'],
                styles: `
.ap-form-embed { padding: 32px 24px; max-width: 640px; margin: 0 auto; }
.ap-form-embed__title { text-align: center; font-size: 1.5rem; font-weight: 700; margin: 0 0 24px; }
.ap-form-embed__placeholder { text-align: center; color: #94a3b8; font-size: 0.875rem; padding: 32px; border: 2px dashed #334155; border-radius: var(--ap-radius, 8px); }`,
                components: [
                    {
                        tagName: 'div',
                        attributes: { class: 'ap-form-embed__inner' },
                        components: [
                            {
                                tagName: 'p',
                                classes: ['ap-form-embed__placeholder'],
                                components: [{ type: 'text', content: 'Paste your form embed code using the panel on the right →' }],
                            },
                        ],
                    },
                ],
                traits: [
                    {
                        type: 'textarea',
                        name: 'embed-code',
                        label: 'Embed code',
                        placeholder: '<div class="klaviyo-form-XXXXX"></div>',
                        changeProp: true,
                    },
                    {
                        type: 'text',
                        name: 'form-title',
                        label: 'Section title',
                        placeholder: 'Join our newsletter',
                        changeProp: true,
                    },
                ],
            },
            init(this: Component) {
                this.on('change:embed-code', () => {
                    const code = (this.get('embed-code') as string | undefined) ?? '';
                    const inner = this.find('.ap-form-embed__inner')[0];
                    if (!inner || !code.trim()) return;
                    inner.components(code);
                });
                this.on('change:form-title', () => {
                    const title = (this.get('form-title') as string | undefined) ?? '';
                    const existing = this.find('.ap-form-embed__title')[0];
                    if (title) {
                        if (existing) {
                            existing.components(title);
                        } else {
                            this.components().add(
                                {
                                    tagName: 'h2',
                                    classes: ['ap-form-embed__title'],
                                    components: [{ type: 'text', content: title }],
                                },
                                { at: 0 },
                            );
                        }
                    } else if (existing) {
                        existing.remove();
                    }
                });
            },
        },
    });

    bm.add('form-embed', {
        label: 'Form Embed',
        category: 'Content',
        media: THUMB_FORM_EMBED,
        content: { type: 'ap-form-embed' },
    });

    bm.add('custom-html', {
        label: 'Custom HTML',
        category: 'Advanced',
        media: THUMB_CUSTOM_HTML,
        content: `<div class="ap-custom-html"><!-- Paste your custom HTML here. Scripts and event handlers are sanitized on publish. --></div>`,
    });
}
