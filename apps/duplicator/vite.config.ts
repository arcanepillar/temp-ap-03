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
    },
});
