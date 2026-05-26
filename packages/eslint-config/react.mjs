import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'

const defaultIgnores = [
  '**/dist/**',
  '**/build/**',
  '**/coverage/**',
  '**/node_modules/**',
  'dist/**',
  'build/**',
  'coverage/**',
  'node_modules/**',
]

export function reactConfig({ ignores = [], rules = [] } = {}) {
  return defineConfig([
    {
      ignores: [...defaultIgnores, ...ignores],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      rules: {
        'no-undef': 'off',
      },
    },
    {
      files: ['**/*.{ts,tsx}'],
      rules: {
        '@typescript-eslint/ban-ts-comment': 'warn',
        '@typescript-eslint/no-empty-object-type': 'warn',
        '@typescript-eslint/no-explicit-any': 'warn',
        '@typescript-eslint/no-unused-vars': [
          'warn',
          {
            args: 'after-used',
            argsIgnorePattern: '^_',
            caughtErrorsIgnorePattern: '^(_|ignore)',
            destructuredArrayIgnorePattern: '^_',
            ignoreRestSiblings: false,
            vars: 'all',
            varsIgnorePattern: '^_',
          },
        ],
      },
    },
    ...rules,
    globalIgnores([...defaultIgnores, ...ignores]),
  ])
}

export default reactConfig()
