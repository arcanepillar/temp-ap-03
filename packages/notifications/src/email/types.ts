/**
 * Constructor options for the Resend email client.
 *
 * `from` must be a verified Resend sender address (e.g. `"Arcane <hello@arcane.app">`).
 * Using an unverified address will cause Resend to reject the send request.
 */
export type EmailClientOptions = {
  apiKey: string
  from: string
}

/** Input for the post-install welcome email. */
export type SendWelcomeInput = {
  to: string
  appName: string
  ownerName?: string
}

/** Input for the uninstall confirmation email sent after an app is removed. */
export type SendGoodbyeInput = {
  to: string
  appName: string
  ownerName?: string
}

/** Input for the trial started email triggered when a merchant begins a free trial. */
export type SendTrialStartedInput = {
  to: string
  appName: string
  trialEndsAt: Date
  ownerName?: string
}

/**
 * Input for the plan upgraded confirmation email.
 *
 * `currentPeriodEnd` is optional — it is only available when BC includes it
 * in the billing webhook, and may be null for immediate-effect upgrades.
 */
export type SendPlanUpgradedInput = {
  to: string
  appName: string
  newTier: string
  currentPeriodEnd?: Date | null
  ownerName?: string
}

/** Input for the payment failed alert email. Sent when a BC billing webhook indicates `PAST_DUE`. */
export type SendPaymentFailedInput = {
  to: string
  appName: string
  ownerName?: string
}

/** Input for the subscription cancelled confirmation email. */
export type SendSubscriptionCancelledInput = {
  to: string
  appName: string
  ownerName?: string
}

/** Input for the trial reminder email sent before the trial period expires. */
export type SendTrialReminderInput = {
  to: string
  appName: string
  trialEndsAt: Date
  ownerName?: string
}
