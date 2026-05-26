/**
 * @module collections/appContent/FAQs
 *
 * Frequently asked questions displayed in a BigCommerce embedded app's help panel.
 *
 * `answer` is rich text rather than plain text because some FAQs benefit from
 * code blocks, lists, or links. The `category` field groups FAQs into labelled
 * sections in the UI; it is a plain-text field rather than a relationship so
 * categories can be ad-hoc without requiring separate taxonomy management.
 *
 * The `/app-content/[appSlug]` API route sorts FAQs by `order` (ascending) so
 * editors control the displayed sequence directly.
 */
import { createAppContentCollection, orderField } from './shared'

export const FAQs = createAppContentCollection({
  slug: 'faqs',
  labels: {
    singular: 'FAQ',
    plural: 'FAQs',
  },
  defaultColumns: ['question', 'app', 'category', 'status', 'updatedAt'],
  fields: [
    {
      name: 'question',
      type: 'text',
      required: true,
    },
    {
      // Rich text so answers can include code blocks, lists, and links.
      name: 'answer',
      type: 'richText',
      required: true,
    },
    {
      // Free-text grouping label (e.g. "Billing", "Getting started").
      // Plain text — no separate taxonomy required for FAQ categories.
      name: 'category',
      type: 'text',
    },
    orderField,
  ],
})
