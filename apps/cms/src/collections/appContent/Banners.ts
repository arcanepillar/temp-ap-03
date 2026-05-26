/**
 * @module collections/appContent/Banners
 *
 * Contextual banner messages shown within a BigCommerce embedded app's UI.
 *
 * Banners are short inline messages (info, success, warning, critical) placed at
 * specific locations in the app interface identified by `placement` (e.g.
 * `'dashboard'`, `'editor'`). The embedded app filters by placement when
 * rendering.
 *
 * The `tone` field maps directly to a design-system banner variant — it must stay
 * in sync with the `@arcane/ui` Banner component's accepted variants.
 *
 * `campaignKey` is an optional free-form string that the Platform API uses to
 * determine eligibility — e.g. `cross_sell:widgets` means the banner only renders
 * when the Platform API confirms the store qualifies for that campaign. If absent,
 * the banner is always shown (subject to status and priority).
 */
import { createAppContentCollection, priorityField } from './shared'

export const Banners = createAppContentCollection({
  slug: 'banners',
  labels: {
    singular: 'Banner',
    plural: 'Banners',
  },
  defaultColumns: ['title', 'app', 'placement', 'status', 'updatedAt'],
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'message',
      type: 'textarea',
      required: true,
    },
    {
      // Maps to a UI design-system banner variant; must stay in sync with @arcane/ui.
      name: 'tone',
      type: 'select',
      defaultValue: 'info',
      options: ['info', 'success', 'warning', 'critical'],
      required: true,
    },
    {
      // Location within the app where this banner should be displayed.
      // The app filters banners by placement at render time.
      name: 'placement',
      type: 'text',
      defaultValue: 'dashboard',
      index: true,
      required: true,
    },
    {
      // Optional Platform API campaign eligibility key.
      // When set, the app will only render this banner when the store is eligible
      // for the named campaign according to the Platform API.
      name: 'campaignKey',
      type: 'text',
      admin: {
        description: 'Optional Platform API eligibility key, for example cross_sell:widgets.',
      },
      index: true,
    },
    {
      name: 'ctaLabel',
      type: 'text',
    },
    {
      name: 'href',
      type: 'text',
    },
    priorityField,
  ],
})
