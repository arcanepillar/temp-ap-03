import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@arcane/bigcommerce-auth/encryption', replacement: path.resolve(__dirname, '../../packages/bigcommerce-auth/src/encryption.ts') },
      { find: '@arcane/bigcommerce-auth', replacement: path.resolve(__dirname, '../../packages/bigcommerce-auth/src/index.ts') },
      { find: '@arcane/canvas-editor/react', replacement: path.resolve(__dirname, '../../packages/canvas-editor/src/react.tsx') },
      { find: '@arcane/canvas-editor', replacement: path.resolve(__dirname, '../../packages/canvas-editor/src/index.ts') },
      { find: '@', replacement: path.resolve(__dirname, '.') },
    ],
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/.pnpm/grapesjs@') || id.includes('/node_modules/grapesjs/')) return 'grapesjs';
          if (id.includes('/node_modules/.pnpm/@grapesjs+react') || id.includes('/node_modules/@grapesjs/react')) return 'grapesjs-react';
          if (id.includes('/node_modules/.pnpm/grapesjs-lory-slider') || id.includes('/node_modules/grapesjs-lory-slider')) return 'grapesjs-lory-slider';
          if (id.includes('/node_modules/.pnpm/lucide-react') || id.includes('/node_modules/lucide-react')) return 'icons';
          if (id.includes('/node_modules/.pnpm/react') || id.includes('/node_modules/react')) return 'react';
        },
      },
    },
  },
});
