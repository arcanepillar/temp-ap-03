/**
 * @module @arcane/notifications
 * Transactional email (Resend) and CRM lifecycle (Brevo) notification clients.
 *
 * Re-exports:
 * - `createEmailClient` — sends lifecycle emails via Resend using React Email templates.
 * - `createCrmClient` — manages Brevo contact attributes and list membership.
 *
 * Both clients are stateless and safe to instantiate once per server start.
 */
export { createEmailClient } from './email/client.js'
export type { EmailClient, } from './email/client.js'
export type {
  EmailClientOptions,
  SendGoodbyeInput,
  SendPaymentFailedInput,
  SendPlanUpgradedInput,
  SendSubscriptionCancelledInput,
  SendTrialReminderInput,
  SendTrialStartedInput,
  SendWelcomeInput,
} from './email/types.js'

export { createCrmClient } from './crm/client.js'
export type { CrmClient } from './crm/client.js'
export type {
  CrmClientOptions,
  CrmListIds,
  MarkChurnedInput,
  UpdatePlanTierInput,
  UpdateTrialingInput,
  UpsertActiveInstallInput,
} from './crm/types.js'
