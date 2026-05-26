import { relaxedTypeScriptRules } from '@arcane/eslint-config'
import { nextjsConfig } from '@arcane/eslint-config/nextjs'

export default nextjsConfig({
  ignores: ['src/payload-types.ts'],
  rules: [relaxedTypeScriptRules],
})
