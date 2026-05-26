/**
 * @module collections/appContent/OnboardingSteps
 *
 * Ordered setup checklist steps shown in a BigCommerce embedded app's onboarding flow.
 *
 * Each step represents a single actionable task a new merchant should complete
 * to get value from the app (e.g. "Install the widget", "Create your first template").
 * The app renders these in `order` sequence and can mark steps complete via local state.
 *
 * `ctaLabel` and `href` are optional — steps can be informational without a direct
 * action button. When `href` is present, the app navigates the user to that path
 * when they click the CTA.
 */
import { createAppContentCollection, orderField } from './shared'

export const OnboardingSteps = createAppContentCollection({
  slug: 'onboardingSteps',
  labels: {
    singular: 'Onboarding Step',
    plural: 'Onboarding Steps',
  },
  defaultColumns: ['title', 'app', 'order', 'status', 'updatedAt'],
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
      // Label for the action button. Omit for informational steps with no direct action.
      name: 'ctaLabel',
      type: 'text',
    },
    {
      // Navigation target for the CTA. Can be an in-app route or an external URL.
      name: 'href',
      type: 'text',
    },
    orderField,
  ],
})
