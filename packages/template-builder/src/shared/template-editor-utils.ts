/**
 * @module template-editor-utils
 * Small utility functions for the CodeMirror template editor.
 */

/** The Handlebars block tag names that have matching close tags. */
const HANDLEBARS_BLOCK_NAMES = new Set(['if', 'unless', 'each']);

/**
 * Returns the closing tag snippet for the innermost unclosed Handlebars block.
 *
 * Used for the "close current block" keyboard shortcut — if the cursor is inside
 * an unclosed `{{#each}}`, this returns `'{{/each}}'`. Returns `null` when all
 * blocks are balanced (nothing to close).
 */
export function getCloseCurrentBlockSnippet(doc: string, pos = doc.length) {
    const stack: string[] = [];
    const source = doc.slice(0, pos);
    const tagRe = /{{{?\s*([#/])?\s*([A-Za-z_][A-Za-z0-9_.-]*)[^}]*}?}}/g;
    let match: RegExpExecArray | null;

    while ((match = tagRe.exec(source))) {
        const marker = match[1];
        const name = match[2];

        if (!HANDLEBARS_BLOCK_NAMES.has(name)) continue;

        if (marker === '#') {
            stack.push(name);
            continue;
        }

        if (marker === '/') {
            const current = stack.at(-1);
            if (current === name) {
                stack.pop();
                continue;
            }

            const matchingIndex = stack.lastIndexOf(name);
            if (matchingIndex >= 0) {
                stack.splice(matchingIndex, 1);
            }
        }
    }

    const opener = stack.at(-1);
    return opener ? `{{/${opener}}}` : null;
}

/**
 * Strips an outer `<style>` or `<script>` wrapper tag if the entire source is wrapped in one.
 *
 * The CSS and JS code editors store raw CSS/JS without wrapper tags. When a template
 * is imported or pasted from a full HTML document, the source may include these tags.
 * This function normalises the content to the bare code so the editor can display it correctly.
 *
 * Returns the original source unchanged if no single outer wrapper tag is found.
 */
export function stripOuterEditorWrapperTag(source: string, tagName: 'style' | 'script') {
    const wrapped = source.match(new RegExp(`^\\s*<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>\\s*$`, 'i'));
    return wrapped ? wrapped[1] : source;
}
