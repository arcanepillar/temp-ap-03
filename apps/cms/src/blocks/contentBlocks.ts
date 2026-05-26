/**
 * @module blocks/contentBlocks
 *
 * Reusable Payload block definitions for structured page content.
 *
 * Blocks are used in the `content` field of both `Pages` and `AppFeaturePages`
 * collections. The website's `ContentRenderer` component maps each block slug
 * to a React component, so new block types must be registered here AND in the
 * renderer — they are two halves of the same contract.
 *
 * Keep block field shapes simple and serialisable: no relationship fields, no
 * uploads. Blocks are rendered on the website (Cloudflare Workers) which has no
 * access to the CMS database and receives blocks as plain JSON.
 */
import type { Block } from 'payload'

/**
 * A freeform rich-text section rendered via Lexical.
 *
 * Used when editors need prose, formatted lists, or links within a page.
 * The Lexical output is serialised to JSON and re-rendered client-side by
 * the website's `RichTextRenderer`.
 */
export const richTextBlock: Block = {
  slug: 'richText',
  labels: {
    singular: 'Rich Text',
    plural: 'Rich Text',
  },
  fields: [
    {
      name: 'content',
      type: 'richText',
      required: true,
    },
  ],
}

/**
 * A prominent call-to-action section with a heading, optional supporting text,
 * and a single button link.
 *
 * `href` is a plain text field (not a Payload relationship) so it can point to
 * external URLs, app install pages, or internal paths without coupling the CMS
 * to the website's routing structure.
 */
export const ctaBlock: Block = {
  slug: 'cta',
  labels: {
    singular: 'Call to Action',
    plural: 'Calls to Action',
  },
  fields: [
    {
      name: 'heading',
      type: 'text',
      required: true,
    },
    {
      name: 'text',
      type: 'textarea',
    },
    {
      name: 'href',
      type: 'text',
      required: true,
    },
    {
      name: 'label',
      type: 'text',
      required: true,
    },
  ],
}

/**
 * A grid of titled feature cards, used on app pages to highlight key capabilities.
 *
 * `heading` is optional so editors can use this block as a plain grid without a
 * section header when immediately following another section that already names
 * the context.
 */
export const featureListBlock: Block = {
  slug: 'featureList',
  labels: {
    singular: 'Feature List',
    plural: 'Feature Lists',
  },
  fields: [
    {
      name: 'heading',
      type: 'text',
    },
    {
      name: 'features',
      type: 'array',
      fields: [
        {
          name: 'title',
          type: 'text',
          required: true,
        },
        {
          name: 'description',
          type: 'textarea',
        },
      ],
    },
  ],
}

/**
 * The complete set of content blocks registered in the CMS.
 * Spread this array into any collection's `blocks` field that needs structured content.
 */
export const contentBlocks = [richTextBlock, ctaBlock, featureListBlock]
