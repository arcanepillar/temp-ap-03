import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
    test: {
        environment: 'node',
        include: ['**/__tests__/**/*.test.ts', '**/__tests__/**/*.test.tsx'],
        coverage: {
            provider: 'v8',
            include: ['lib/services/**'],
        },
    },
    resolve: {
        alias: {
            '@arcane/ui': path.resolve(__dirname, '../../packages/ui/src/index.ts'),
            '@': path.resolve(__dirname, '.'),
        },
    },
});
