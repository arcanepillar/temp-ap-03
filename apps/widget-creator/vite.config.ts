import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
    plugins: [react()],
    resolve: {
        alias: [
            { find: '@arcane/template-builder/code-editor', replacement: path.resolve(__dirname, '../../packages/template-builder/src/shared/code-editor.tsx') },
            { find: '@arcane/template-builder/field-editor-dialog', replacement: path.resolve(__dirname, '../../packages/template-builder/src/schema-builder/field-editor-dialog.tsx') },
            { find: '@arcane/template-builder/schema-builder/types', replacement: path.resolve(__dirname, '../../packages/template-builder/src/schema-builder/types.ts') },
            { find: '@arcane/template-builder/schema-builder/utils', replacement: path.resolve(__dirname, '../../packages/template-builder/src/schema-builder/utils.ts') },
            { find: '@arcane/template-builder/schema-builder', replacement: path.resolve(__dirname, '../../packages/template-builder/src/schema-builder/schema-builder.tsx') },
            { find: '@arcane/template-builder/template-authoring', replacement: path.resolve(__dirname, '../../packages/template-builder/src/template-authoring.ts') },
            { find: '@arcane/template-builder/template-authoring-tools', replacement: path.resolve(__dirname, '../../packages/template-builder/src/shared/template-authoring-tools.tsx') },
            { find: '@arcane/template-builder/template-code-panel', replacement: path.resolve(__dirname, '../../packages/template-builder/src/shared/template-code-panel.tsx') },
            { find: '@arcane/template-builder/template-editor-autocomplete', replacement: path.resolve(__dirname, '../../packages/template-builder/src/shared/template-editor-autocomplete.ts') },
            { find: '@arcane/template-builder/template-editor-utils', replacement: path.resolve(__dirname, '../../packages/template-builder/src/shared/template-editor-utils.ts') },
            { find: '@arcane/template-builder/template-version', replacement: path.resolve(__dirname, '../../packages/template-builder/src/template-version.ts') },
            { find: '@arcane/template-builder/template-variables', replacement: path.resolve(__dirname, '../../packages/template-builder/src/schema-builder/template-variables.tsx') },
            { find: '@arcane/template-builder', replacement: path.resolve(__dirname, '../../packages/template-builder/src/index.ts') },
            { find: '@arcane/ui', replacement: path.resolve(__dirname, '../../packages/ui/src/index.ts') },
            { find: '@codemirror/autocomplete', replacement: path.resolve(__dirname, 'node_modules/@codemirror/autocomplete') },
            { find: '@codemirror/commands', replacement: path.resolve(__dirname, 'node_modules/@codemirror/commands') },
            { find: '@codemirror/lang-css', replacement: path.resolve(__dirname, 'node_modules/@codemirror/lang-css') },
            { find: '@codemirror/lang-html', replacement: path.resolve(__dirname, 'node_modules/@codemirror/lang-html') },
            { find: '@codemirror/lang-javascript', replacement: path.resolve(__dirname, 'node_modules/@codemirror/lang-javascript') },
            { find: '@codemirror/language', replacement: path.resolve(__dirname, 'node_modules/@codemirror/language') },
            { find: '@codemirror/lint', replacement: path.resolve(__dirname, 'node_modules/@codemirror/lint') },
            { find: '@codemirror/state', replacement: path.resolve(__dirname, 'node_modules/@codemirror/state') },
            { find: '@codemirror/view', replacement: path.resolve(__dirname, 'node_modules/@codemirror/view') },
            { find: '@dnd-kit/core', replacement: path.resolve(__dirname, 'node_modules/@dnd-kit/core') },
            { find: '@dnd-kit/modifiers', replacement: path.resolve(__dirname, 'node_modules/@dnd-kit/modifiers') },
            { find: '@dnd-kit/sortable', replacement: path.resolve(__dirname, 'node_modules/@dnd-kit/sortable') },
            { find: '@dnd-kit/utilities', replacement: path.resolve(__dirname, 'node_modules/@dnd-kit/utilities') },
            { find: '@uiw/react-codemirror', replacement: path.resolve(__dirname, 'node_modules/@uiw/react-codemirror') },
            { find: 'lucide-react', replacement: path.resolve(__dirname, 'node_modules/lucide-react') },
            { find: 'sonner', replacement: path.resolve(__dirname, 'node_modules/sonner') },
            { find: 'react/jsx-dev-runtime', replacement: path.resolve(__dirname, 'node_modules/react/jsx-dev-runtime.js') },
            { find: 'react/jsx-runtime', replacement: path.resolve(__dirname, 'node_modules/react/jsx-runtime.js') },
            { find: 'react', replacement: path.resolve(__dirname, 'node_modules/react/index.js') },
            { find: '@', replacement: path.resolve(__dirname, '.') },
        ],
    },
    build: {
        outDir: 'dist/client',
        emptyOutDir: true,
        rollupOptions: {
            output: {
                manualChunks(id) {
                    if (
                        id.includes('/node_modules/.pnpm/@codemirror+lang-')
                        || id.includes('/node_modules/.pnpm/@lezer+css@')
                        || id.includes('/node_modules/.pnpm/@lezer+html@')
                        || id.includes('/node_modules/.pnpm/@lezer+javascript@')
                        || id.includes('/node_modules/@codemirror/lang-')
                        || id.includes('/node_modules/@lezer/css')
                        || id.includes('/node_modules/@lezer/html')
                        || id.includes('/node_modules/@lezer/javascript')
                    ) {
                        return 'codemirror-languages';
                    }

                    if (
                        id.includes('/node_modules/.pnpm/@codemirror+')
                        || id.includes('/node_modules/.pnpm/@lezer+')
                        || id.includes('/node_modules/.pnpm/@uiw+react-codemirror')
                        || id.includes('/node_modules/.pnpm/@uiw+codemirror-extensions-basic-setup')
                        || id.includes('/node_modules/.pnpm/codemirror@')
                        || id.includes('/node_modules/@codemirror/')
                        || id.includes('/node_modules/@lezer/')
                        || id.includes('/node_modules/@uiw/react-codemirror')
                        || id.includes('/node_modules/codemirror/')
                    ) {
                        return 'codemirror-core';
                    }
                },
            },
        },
    },
});
