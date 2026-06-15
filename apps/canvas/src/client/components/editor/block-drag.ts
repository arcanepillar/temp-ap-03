/**
 * @module client/components/editor/block-drag
 * Shared GrapesJS block drag helpers for Canvas' custom React block panels.
 *
 * GrapesJS' native BlocksView normally owns both content normalization and the
 * drag lifecycle. Canvas renders blocks in React, so this module restores the
 * two pieces the native view expects: block content must be a valid GrapesJS
 * content payload, and every `Blocks.startDrag()` must be paired with
 * `Blocks.endDrag()` once the pointer is released.
 */
import type { Block, BlockProperties, Editor as GrapesEditor } from 'grapesjs';

type HtmlCssBlockContent = {
    html?: unknown;
    css?: unknown;
};

/**
 * Converts legacy Canvas `{ html, css }` block payloads into a GrapesJS-native
 * HTML string. GrapesJS parses `<style>` tags during component insertion, which
 * keeps block CSS in the CSS composer instead of creating a bogus wrapper
 * component with unused `html` and `css` model properties.
 */
export function getNormalizedBlockContent(block: Block): BlockProperties['content'] {
    const content = block.get('content') as BlockProperties['content'] | HtmlCssBlockContent;

    if (
        content
        && typeof content === 'object'
        && !Array.isArray(content)
        && typeof (content as HtmlCssBlockContent).html === 'string'
    ) {
        const html = (content as HtmlCssBlockContent).html as string;
        const css = typeof (content as HtmlCssBlockContent).css === 'string'
            ? (content as HtmlCssBlockContent).css as string
            : '';

        return css.trim() ? `${html}\n<style>${css}</style>` : html;
    }

    return content as BlockProperties['content'];
}

/**
 * Starts a drag from Canvas' React-rendered block cards using GrapesJS' custom
 * block drag API. The block content is normalized once before drag so both the
 * temporary drag model and final drop use the same valid payload.
 */
export function startBlockDrag(editor: GrapesEditor, block: Block, event: MouseEvent) {
    block.set('content', getNormalizedBlockContent(block));
    editor.Blocks.startDrag(block, event);

    // React owns the visible block DOM, so GrapesJS cannot attach its native
    // BlockView mouseup handler. Pair start/end explicitly to clear dragSource,
    // select the dropped component, and emit block:drag:end consistently.
    const stopDrag = () => {
        editor.Blocks.endDrag();
    };

    document.addEventListener('pointerup', stopDrag, { once: true });
}
