/**
 * @module @arcane/template-builder
 * Widget template authoring UI components and utilities for the Widgets app.
 *
 * Re-exports:
 * - `schema-builder/` — React components for building the BC widget JSON schema.
 * - `shared/` — CodeMirror editor, autocomplete engine, and template panel components.
 * - `template-authoring` — validation, preview, and change summary logic (pure functions).
 * - `template-version` — version number utilities.
 */
export * from './schema-builder/field-editor-dialog';
export * from './schema-builder/schema-builder';
export * from './schema-builder/template-variables';
export * from './schema-builder/types';
export * from './schema-builder/utils';
export * from './shared/code-editor';
export * from './shared/template-authoring-tools';
export * from './shared/template-code-panel';
export * from './shared/template-editor-autocomplete';
export * from './shared/template-editor-utils';
