import { describe, expect, it } from 'vitest';
import { CANVAS_RTE_ACTIONS, CANVAS_RTE_BOOT_ACTIONS, createCanvasRichTextEditorConfig, plainTextToRichTextHtml } from '../canvas-rte';

describe('Canvas rich text adapter', () => {
  it('uses a curated local GrapesJS RTE action set', () => {
    expect(createCanvasRichTextEditorConfig().actions).toEqual(CANVAS_RTE_BOOT_ACTIONS);
    expect(CANVAS_RTE_ACTIONS).toEqual([
      'bold',
      'italic',
      'underline',
      'strikethrough',
      'link',
      'canvas-heading',
      'canvas-paragraph',
      'canvas-clear',
    ]);
  });

  it('escapes pasted plain text while preserving line breaks', () => {
    expect(plainTextToRichTextHtml('One\n<script>alert(1)</script> & two')).toBe('One<br>&lt;script&gt;alert(1)&lt;/script&gt; &amp; two');
  });
});
