import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: {
      '@arcane/bigcommerce-auth/encryption': path.resolve(__dirname, '../../packages/bigcommerce-auth/src/encryption.ts'),
      '@arcane/bigcommerce-auth': path.resolve(__dirname, '../../packages/bigcommerce-auth/src/index.ts'),
      '@arcane/canvas-editor': path.resolve(__dirname, '../../packages/canvas-editor/src/index.ts'),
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
