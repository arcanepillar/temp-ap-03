# Page Duplicator Known Gaps

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-17`
- Canonical sources: `docs/ai/progress/current-task.md`, `src/client/components/page-duplicator/`

## Product Limitations

- When destination mode is `new`, the destination snapshot fetch is skipped (restore point is not created for new pages).
- Dragging a layout from inside a layout dropzone still stages the individual widget, not the parent layout.
- Cross-region drag of items INTO a layout dropzone is not supported; only region-level moves are live-updated via `onDragOver`.

## Coverage Gaps

- Auth flow is not covered by automated tests.
- Complex composed UI (tabs, billing page, widget editor) are not covered by automated tests.
