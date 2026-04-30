const HANDLEBARS_BLOCK_NAMES = new Set(['if', 'unless', 'each']);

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

export function stripOuterEditorWrapperTag(source: string, tagName: 'style' | 'script') {
    const wrapped = source.match(new RegExp(`^\\s*<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>\\s*$`, 'i'));
    return wrapped ? wrapped[1] : source;
}
