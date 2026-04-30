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
      name: 'ctaLabel',
      type: 'text',
    },
    {
      name: 'href',
      type: 'text',
    },
    orderField,
  ],
})
