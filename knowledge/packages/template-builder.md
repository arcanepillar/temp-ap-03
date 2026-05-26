# @arcane/template-builder

- Location: `packages/template-builder/`
- Entry: `packages/template-builder/src/index.ts`
- Subpaths:
  - `@arcane/template-builder/code-editor`
  - `@arcane/template-builder/template-authoring`
  - `@arcane/template-builder/template-version`

## Purpose

Shared React template authoring surface for the Widgets and Widget Creator embedded apps.

The package owns the visual schema builder, field editor dialog, template variable palette,
CodeMirror editor wrapper, template code panel, autocomplete helpers, authoring validation helpers,
and template version helpers.

## Consumers

- `apps/widgets`
- `apps/widget-creator`

Apps should import from `@arcane/template-builder` or its documented subpaths. Apps must not import
template builder files from each other.

## Runtime Notes

- Consumers compile the package source through their Vite/Hono runtime.
- Consumer Tailwind CSS must scan `packages/template-builder/src`.
- Consumer Vite/Vitest config must resolve the package source, subpaths, React runtime, `@arcane/ui`,
  and the editor dependencies from the app-local dependency graph until the workspace package is
  installed as a normal linked package.
- The shared Schema Builder Add Field action opens the field editor dialog directly. The dialog owns
  the field type selector, so type choice happens inside the popup.
