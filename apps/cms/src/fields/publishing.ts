/**
 * @module fields/publishing
 *
 * Shared publish-state fields spread into every content collection that has a
 * draft/published lifecycle.
 *
 * We use a manual `status` select rather than Payload's built-in Draft/Publish
 * system because the built-in system requires Payload Versions (which keeps full
 * document history in the DB). For this CMS the simpler two-state model is
 * sufficient and avoids the storage overhead of versioned documents.
 *
 * The `publishedOrAuthenticated` access rule relies on the `status` field equalling
 * `'published'` — the field name and value are part of a shared contract between
 * `access/authenticated.ts` and every collection that spreads `publishingFields`.
 */
import type { Field } from 'payload'

export const publishingFields: Field[] = [
  {
    // Two-state lifecycle: 'draft' (default) keeps the document hidden from the public;
    // 'published' makes it visible to unauthenticated API consumers.
    name: 'status',
    type: 'select',
    defaultValue: 'draft',
    index: true,
    options: [
      {
        label: 'Draft',
        value: 'draft',
      },
      {
        label: 'Published',
        value: 'published',
      },
    ],
    required: true,
  },
  {
    // Manually set by editors when publishing. Not auto-populated by a hook so
    // editors can backdate historical content (e.g. migrating old changelog entries).
    name: 'publishedAt',
    type: 'date',
    admin: {
      date: {
        pickerAppearance: 'dayAndTime',
      },
      position: 'sidebar',
    },
    index: true,
  },
]
