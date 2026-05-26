/**
 * @module @arcane/ui
 * Shared React component library for Arcane & Pillar embedded apps and the website.
 *
 * All primitive components (Badge, Button, Card, etc.) are thin wrappers around
 * shadcn/ui built on Radix UI primitives with Tailwind CSS variants via CVA.
 * Composed components (Nav, Footer, PlanSelector) add app-specific functionality.
 *
 * Import individual components by name — do not import the whole barrel to avoid
 * bundling unused components in edge/browser runtimes.
 */
export * from './alert-dialog'
export * from './badge'
export * from './channel-selector'
export * from './entity-selector'
export * from './plan-gate'
export * from './upgrade-prompt'
export * from './billing'
export * from './button'
export * from './card'
export * from './checkbox'
export * from './command'
export * from './dialog'
export * from './footer'
export * from './input'
export * from './input-group'
export * from './label'
export * from './nav'
export * from './popover'
export * from './radio-group'
export * from './scroll-area'
export * from './select'
export * from './separator'
export * from './sheet'
export * from './skeleton'
export * from './sonner'
export * from './textarea'
export * from './utils'
