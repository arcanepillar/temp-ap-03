import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
    resolve: {
        alias: {
            '@': path.resolve(__dirname, '.'),
        },
    },
    build: {
        emptyOutDir: true,
        outDir: 'dist/server',
        sourcemap: true,
        ssr: 'src/server/index.ts',
        target: 'node20',
        rollupOptions: {
            output: {
                chunkFileNames: 'chunks/[name]-[hash].mjs',
                entryFileNames: 'index.mjs',
                format: 'esm',
            },
        },
    },
});
