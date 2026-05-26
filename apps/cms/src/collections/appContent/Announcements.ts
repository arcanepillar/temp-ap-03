/**
 * @module collections/appContent/Announcements
 *
 * Scheduled announcements displayed inside a BigCommerce embedded app's dashboard.
 *
 * Unlike banners, announcements are typically full-width informational messages
 * (e.g. scheduled maintenance, new feature launches) rather than contextual
 * UI chrome. The `startsAt` / `endsAt` date window allows editors to schedule
 * time-bound announcements in advance. The embedded app is responsible for
 * filtering to the current date range at render time.
 *
 * `priority` (descending sort) controls stacking order when multiple announcements
 * are active simultaneously.
 */
import { createAppContentCollection, priorityField } from './shared'

export const Announcements = createAppContentCollection({
  slug: 'announcements',
  labels: {
    singular: 'Announcement',
    plural: 'Announcements',
  },
  defaultColumns: ['title', 'app', 'status', 'publishedAt', 'updatedAt'],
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
      // Optional window for time-bounded announcements.
      // The app filters client-side; the CMS does not enforce the window automatically.
      name: 'startsAt',
      type: 'date',
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
        },
      },
    },
    {
      name: 'endsAt',
      type: 'date',
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
        },
      },
    },
    priorityField,
  ],
})
