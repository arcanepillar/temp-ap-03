import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

const defaultIgnores = [
  '.next/**',
  'out/**',
  'dist/**',
  'build/**',
  'next-env.d.ts',
]

export function nextjsConfig({ ignores = [], rules = [] } = {}) {
  return defineConfig([
    ...nextVitals,
    ...nextTs,
    ...rules,
    globalIgnores([...defaultIgnores, ...ignores]),
  ])
}

export default nextjsConfig()
