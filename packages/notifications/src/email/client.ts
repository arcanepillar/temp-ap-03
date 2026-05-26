/**
 * @module @arcane/notifications/email
 * Resend-based transactional email client for merchant lifecycle events.
 *
 * Each send method renders its `@react-email` template to an HTML string,
 * then dispatches it via Resend with a 3-second timeout. The timeout prevents
 * a slow Resend response from delaying the caller's webhook acknowledgement.
 *
 * Templates live in `./templates/` and are rendered server-side — they are
 * not browser components and must not import any browser-only APIs.
 */
import { render } from '@react-email/render'
import React from 'react'
import { Resend } from 'resend'
import { GoodbyeEmail } from './templates/goodbye.js'
import { PaymentFailedEmail } from './templates/payment-failed.js'
import { PlanUpgradedEmail } from './templates/plan-upgraded.js'
import { SubscriptionCancelledEmail } from './templates/subscription-cancelled.js'
import { TrialReminderEmail } from './templates/trial-reminder.js'
import { TrialStartedEmail } from './templates/trial-started.js'
import { WelcomeEmail } from './templates/welcome.js'
import type {
  EmailClientOptions,
  SendGoodbyeInput,
  SendPaymentFailedInput,
  SendPlanUpgradedInput,
  SendSubscriptionCancelledInput,
  SendTrialReminderInput,
  SendTrialStartedInput,
  SendWelcomeInput,
} from './types.js'

/**
 * Request timeout for Resend API calls.
 * Short timeout so a Resend outage does not block the webhook handler response.
 */
const TIMEOUT_MS = 3000

/**
 * Races a promise against a timeout rejection.
 *
 * Used to cap Resend API call duration. The calling code should catch the
 * timeout error and decide whether to retry or log-and-continue.
 */
function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Email send timed out')), TIMEOUT_MS),
    ),
  ])
}

/**
 * Creates a Resend transactional email client.
 *
 * The returned object exposes one method per merchant lifecycle event.
 * Each method renders the appropriate React Email template and sends it
 * via Resend. Templates are rendered to static HTML at call time —
 * there is no caching because `ownerName` and dates vary per merchant.
 */
export function createEmailClient(options: EmailClientOptions) {
  const resend = new Resend(options.apiKey)

  /**
   * Core send helper that dispatches a pre-rendered HTML email via Resend.
   * All public methods delegate to this after rendering their template.
   */
  async function send(to: string, subject: string, html: string): Promise<void> {
    await withTimeout(
      resend.emails.send({ from: options.from, to, subject, html }),
    )
  }

  return {
    /** Sends the post-install welcome email to a new merchant. */
    sendWelcome: async (input: SendWelcomeInput): Promise<void> => {
      const html = await render(React.createElement(WelcomeEmail, { appName: input.appName, ownerName: input.ownerName }))
      await send(input.to, `Welcome to ${input.appName}`, html)
    },

    /** Sends the uninstall confirmation email after the app is removed. */
    sendGoodbye: async (input: SendGoodbyeInput): Promise<void> => {
      const html = await render(React.createElement(GoodbyeEmail, { appName: input.appName, ownerName: input.ownerName }))
      await send(input.to, `${input.appName} has been uninstalled`, html)
    },

    /** Sends the trial started confirmation email with the trial end date. */
    sendTrialStarted: async (input: SendTrialStartedInput): Promise<void> => {
      const html = await render(React.createElement(TrialStartedEmail, { appName: input.appName, trialEndsAt: input.trialEndsAt, ownerName: input.ownerName }))
      await send(input.to, `Your ${input.appName} trial has started`, html)
    },

    /**
     * Sends the plan upgraded confirmation email.
     * The tier label is title-cased for display (e.g. `'pro'` → `'Pro'`).
     */
    sendPlanUpgraded: async (input: SendPlanUpgradedInput): Promise<void> => {
      const html = await render(React.createElement(PlanUpgradedEmail, { appName: input.appName, newTier: input.newTier, currentPeriodEnd: input.currentPeriodEnd, ownerName: input.ownerName }))
      const tierLabel = input.newTier.charAt(0).toUpperCase() + input.newTier.slice(1)
      await send(input.to, `You're now on the ${tierLabel} plan for ${input.appName}`, html)
    },

    /** Sends the payment failed alert email. The merchant must update their BC payment method. */
    sendPaymentFailed: async (input: SendPaymentFailedInput): Promise<void> => {
      const html = await render(React.createElement(PaymentFailedEmail, { appName: input.appName, ownerName: input.ownerName }))
      await send(input.to, `Action required: payment failed for ${input.appName}`, html)
    },

    /** Sends the subscription cancelled confirmation email. */
    sendSubscriptionCancelled: async (input: SendSubscriptionCancelledInput): Promise<void> => {
      const html = await render(React.createElement(SubscriptionCancelledEmail, { appName: input.appName, ownerName: input.ownerName }))
      await send(input.to, `Your ${input.appName} subscription has been cancelled`, html)
    },

    /** Sends the trial expiry reminder email a configurable number of days before the trial ends. */
    sendTrialReminder: async (input: SendTrialReminderInput): Promise<void> => {
      const html = await render(React.createElement(TrialReminderEmail, { appName: input.appName, trialEndsAt: input.trialEndsAt, ownerName: input.ownerName }))
      await send(input.to, `Your ${input.appName} trial ends soon`, html)
    },
  }
}

/** Inferred type of the object returned by `createEmailClient`. */
export type EmailClient = ReturnType<typeof createEmailClient>
