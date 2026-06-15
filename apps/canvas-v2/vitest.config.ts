import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['lib/**/__tests__/**/*.test.ts', 'src/**/__tests__/**/*.test.ts'],
  },
  resolve: {
    alias: [
      { find: '@arcane/bigcommerce-auth/encryption', replacement: path.resolve(__dirname, '../../packages/bigcommerce-auth/src/encryption.ts') },
      { find: '@arcane/bigcommerce-auth', replacement: path.resolve(__dirname, '../../packages/bigcommerce-auth/src/index.ts') },
      { find: '@arcane/canvas-editor/react', replacement: path.resolve(__dirname, '../../packages/canvas-editor/src/react.tsx') },
      { find: '@arcane/canvas-editor', replacement: path.resolve(__dirname, '../../packages/canvas-editor/src/index.ts') },
      { find: '@', replacement: path.resolve(__dirname, '.') },
    ],
  },
});
