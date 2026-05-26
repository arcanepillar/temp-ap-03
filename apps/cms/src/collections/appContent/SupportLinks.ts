/**
 * @module collections/appContent/SupportLinks
 *
 * Curated support resource links shown in a BigCommerce embedded app's help panel.
 *
 * These links give merchants quick access to documentation, community forums,
 * video tutorials, or support chat without leaving the app. The embedded app
 * renders them in `order` sequence.
 *
 * `href` is a plain text URL — no Payload relationship — because support resources
 * may point to external domains (e.g. BigCommerce Help Center, YouTube, Intercom).
 */
import { createAppContentCollection, orderField } from './shared'

export const SupportLinks = createAppContentCollection({
  slug: 'supportLinks',
  labels: {
    singular: 'Support Link',
    plural: 'Support Links',
  },
  defaultColumns: ['label', 'app', 'status', 'updatedAt'],
  fields: [
    {
      // Human-readable button or link label shown in the help panel.
      name: 'label',
      type: 'text',
      required: true,
    },
    {
      // Destination URL — may point to any external domain.
      name: 'href',
      type: 'text',
      required: true,
    },
    {
      // Optional tooltip or subtitle text giving context about the resource.
      name: 'description',
      type: 'textarea',
    },
    orderField,
  ],
})
