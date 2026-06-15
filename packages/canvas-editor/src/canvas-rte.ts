/**
 * @module canvas-rte
 * Canvas-owned rich text behavior for GrapesJS. This keeps common text editing
 * inside the bundled GrapesJS RTE instead of loading CKEditor from a CDN.
 */
import type { Editor, EditorConfig } from 'grapesjs';

export const CANVAS_RTE_BOOT_ACTIONS = [
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'link',
] as const;

export const CANVAS_RTE_ACTIONS = [
  ...CANVAS_RTE_BOOT_ACTIONS,
  'canvas-heading',
  'canvas-paragraph',
  'canvas-clear',
] as const;

type CanvasRte = {
  exec(command: string, value?: string): void;
  insertHTML(value: string): void;
};

/** Builds the GrapesJS rich text configuration used by Canvas V2. */
export function createCanvasRichTextEditorConfig(): NonNullable<EditorConfig['richTextEditor']> {
  return {
    actions: [...CANVAS_RTE_BOOT_ACTIONS],
    onPaste: ({ ev, rte }) => {
      ev.preventDefault();
      const clipboardData = (ev as ClipboardEvent & { clipboardData?: { getData(type: string): string } }).clipboardData;
      const text = clipboardData?.getData('text/plain') ?? '';
      rte.insertHTML(plainTextToRichTextHtml(text));
    },
    stylePrefix: 'ap-canvas-rte-',
  };
}

/** Registers Canvas-specific actions on the bundled GrapesJS RTE. */
export function registerCanvasRichTextActions(editor: Editor): void {
  const rte = editor.RichTextEditor;
  if (rte.get('canvas-heading')) return;

  rte.add('canvas-heading', {
    attributes: { title: 'Heading' },
    icon: createRichTextActionIcon('H2', 'strong'),
    result: (activeRte: CanvasRte) => activeRte.exec('formatBlock', 'h2'),
  });
  rte.add('canvas-paragraph', {
    attributes: { title: 'Paragraph' },
    icon: createRichTextActionIcon('P'),
    result: (activeRte: CanvasRte) => activeRte.exec('formatBlock', 'p'),
  });
  rte.add('canvas-clear', {
    attributes: { title: 'Clear formatting' },
    icon: createRichTextActionIcon('Tx'),
    result: (activeRte: CanvasRte) => {
      activeRte.exec('removeFormat');
      activeRte.exec('unlink');
    },
  });
}

type CanvasRteDocument = {
  createElement(tagName: string): HTMLElement;
};

type CanvasRteTextElement = {
  textContent: string | null;
};

/** Creates DOM icons because GrapesJS 0.23 appends custom RTE icons as nodes. */
function createRichTextActionIcon(label: string, tagName: 'span' | 'strong' = 'span'): string | HTMLElement {
  const documentRef = (globalThis as { document?: CanvasRteDocument }).document;
  if (!documentRef) return label;
  const element = documentRef.createElement(tagName);
  (element as unknown as CanvasRteTextElement).textContent = label;
  return element;
}

/** Converts pasted plain text to safe inline HTML while preserving line breaks. */
export function plainTextToRichTextHtml(value: string): string {
  return escapeHtmlText(value).replace(/(?:\r\n|\r|\n)/g, '<br>');
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
