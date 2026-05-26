/**
 * @module collections/appContent/FeatureFlags
 *
 * CMS-managed feature flags consumed by BigCommerce embedded apps at runtime.
 *
 * Feature flags allow the team to enable or disable in-app features without
 * a code deploy. The `/app-content/[appSlug]` API route reduces all flag
 * documents for an app into a flat `{ [key]: boolean }` dictionary so the
 * embedded app can check `featureFlags['new_onboarding_flow']` directly.
 *
 * The `key` field is an arbitrary programmer-defined string that must match the
 * key used in the app's source code. There is no enforcement of naming convention
 * at the CMS level — document this in the app's own docs when adding new flags.
 *
 * Note: these are simple CMS-side toggles, not a full feature-flag platform
 * (no user segmentation, no gradual rollout). For complex rollout scenarios,
 * use the Platform API's plan/subscription entitlements instead.
 */
import { createAppContentCollection } from './shared'

export const FeatureFlags = createAppContentCollection({
  slug: 'featureFlags',
  labels: {
    singular: 'Feature Flag',
    plural: 'Feature Flags',
  },
  defaultColumns: ['key', 'app', 'enabled', 'status', 'updatedAt'],
  fields: [
    {
      // Programmer-defined identifier that must match the key checked in app source code.
      name: 'key',
      type: 'text',
      index: true,
      required: true,
    },
    {
      // The boolean value exposed in the featureFlags dictionary.
      name: 'enabled',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      // Human-readable explanation of what the flag controls. Not exposed via API.
      name: 'description',
      type: 'textarea',
    },
  ],
})
