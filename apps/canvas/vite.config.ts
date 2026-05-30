import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
    plugins: [react()],
    resolve: {
        alias: {
            '@arcane/ui': path.resolve(__dirname, '../../packages/ui/src/index.ts'),
            '@': path.resolve(__dirname, '.'),
        },
    },
    build: {
        outDir: 'dist/client',
        emptyOutDir: true,
        // GrapesJS is a large editor-only dependency. Keep it in its own lazy
        // chunk and split stable vendor code so the page picker stays small.
        chunkSizeWarningLimit: 1200,
        rollupOptions: {
            output: {
                manualChunks(id) {
                    if (id.includes('/node_modules/grapesjs/')) return 'grapes';
                    if (id.includes('/node_modules/lucide-react/')) return 'icons';
                    if (id.includes('/node_modules/')) return 'vendor';
                },
            },
        },
    },
});
