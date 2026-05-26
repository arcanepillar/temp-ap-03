/**
 * @module collections/appContent/Promotions
 *
 * Time-bounded promotional messages displayed inside a BigCommerce embedded app.
 *
 * Promotions are richer than banners — they include a full description and are
 * typically used for upsell nudges, limited-time offers, or cross-app cross-sell
 * campaigns (e.g. promoting the Widgets app from within the Duplicator app).
 *
 * Like `Banners`, the `campaignKey` field connects to the Platform API to gate
 * display based on store eligibility — e.g. only show a Widgets cross-sell to
 * stores that don't already have Widgets installed.
 *
 * `startsAt` / `endsAt` are day-precision (no time picker) unlike Announcements,
 * because promotions are typically calendar-aligned campaigns rather than
 * time-sensitive operational messages.
 */
import { createAppContentCollection, priorityField } from './shared'

export const Promotions = createAppContentCollection({
  slug: 'promotions',
  labels: {
    singular: 'Promotion',
    plural: 'Promotions',
  },
  defaultColumns: ['title', 'app', 'status', 'publishedAt', 'updatedAt'],
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'description',
      type: 'textarea',
      required: true,
    },
    {
      // Optional Platform API campaign eligibility key.
      // When set, the app only renders this promotion when the store is eligible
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
    {
      // Day-precision schedule window (no time picker — promotions are calendar-aligned).
      name: 'startsAt',
      type: 'date',
    },
    {
      name: 'endsAt',
      type: 'date',
    },
    priorityField,
  ],
})
