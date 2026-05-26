/**
 * @module @arcane/notifications/crm
 * Brevo (formerly Sendinblue) CRM client for merchant lifecycle management.
 *
 * Manages contact list membership and attributes in Brevo as merchants move
 * through install → trialing → active → churned lifecycle states. This keeps
 * Brevo in sync with the app's subscription data so marketing automation
 * (onboarding sequences, retention campaigns, win-back flows) fires correctly.
 *
 * All operations use the Brevo `/contacts` POST endpoint with `updateEnabled: true`,
 * which upserts the contact — safe to call on every install/webhook without
 * first checking whether the contact already exists.
 */
import type {
  CrmClientOptions,
  MarkChurnedInput,
  UpdatePlanTierInput,
  UpdateTrialingInput,
  UpsertActiveInstallInput,
} from './types.js'

const BREVO_BASE = 'https://api.brevo.com/v3'

/**
 * Request timeout for Brevo API calls.
 *
 * CRM updates are best-effort fire-and-forget. A short timeout ensures
 * a slow Brevo response does not delay the caller's webhook acknowledgement.
 */
const TIMEOUT_MS = 3000

/** Minimal Brevo contact upsert request body. */
type BrevoUpsertContactBody = {
  email: string
  updateEnabled: boolean
  listIds?: number[]
  unlinkListIds?: number[]
  attributes?: Record<string, string>
}

/**
 * Sends a POST request to the Brevo API with a timeout.
 *
 * Throws on non-OK HTTP status without reading the full response body
 * (the body is only consumed for the status code to avoid logging PII
 * that Brevo may include in error responses).
 */
async function brevoRequest(path: string, apiKey: string, body: unknown): Promise<void> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const res = await fetch(`${BREVO_BASE}${path}`, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })

    if (!res.ok) {
      // Read body only for error classification — never log email addresses
      const code = res.status
      throw new Error(`Brevo request to ${path} failed with status ${code}`)
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Creates a Brevo CRM client scoped to the given app.
 *
 * Contact attributes are namespaced with `attributePrefix` (e.g. `DUPLICATOR_STATUS`)
 * so multiple apps can coexist in the same Brevo account without overwriting
 * each other's contact data.
 */
export function createCrmClient(options: CrmClientOptions) {
  const { apiKey, attributePrefix: prefix, listIds } = options

  /** Prefixes a Brevo attribute name with the app's namespace. */
  const attr = (key: string) => `${prefix}_${key}`

  return {
    /**
     * Upserts a merchant contact as an active installer.
     *
     * Adds the contact to the `active` list and removes them from `churned`
     * so re-installs do not leave the merchant in the churned segment.
     * `FIRST_INSTALL_AT` is only set on the first install to preserve the
     * original install date for cohort analysis.
     */
    upsertActiveInstall: async (input: UpsertActiveInstallInput): Promise<void> => {
      const attributes: Record<string, string> = {
        [attr('STATUS')]: 'active',
        [attr('INSTALLED_AT')]: input.installedAt.toISOString().split('T')[0],
      }

      if (input.isFirstInstall) {
        attributes[attr('FIRST_INSTALL_AT')] = input.installedAt.toISOString().split('T')[0]
      }

      const body: BrevoUpsertContactBody = {
        email: input.email,
        updateEnabled: true,
        listIds: [listIds.active],
        unlinkListIds: [listIds.churned],
        attributes,
      }

      await brevoRequest('/contacts', apiKey, body)
    },

    /**
     * Marks a merchant as churned after an uninstall.
     *
     * Moves the contact from `active` and `trialing` to `churned` so they
     * enter any configured win-back automation in Brevo. Does not delete
     * the contact — churn data is retained for analytics.
     */
    markChurned: async (input: MarkChurnedInput): Promise<void> => {
      const body: BrevoUpsertContactBody = {
        email: input.email,
        updateEnabled: true,
        listIds: [listIds.churned],
        unlinkListIds: [listIds.active, listIds.trialing],
        attributes: {
          [attr('STATUS')]: 'churned',
          [attr('UNINSTALLED_AT')]: input.uninstalledAt.toISOString().split('T')[0],
        },
      }

      await brevoRequest('/contacts', apiKey, body)
    },

    /**
     * Records a trial start and adds the contact to the trialing segment.
     *
     * `TRIAL_ENDS_AT` is used by Brevo time-based triggers to send the
     * trial reminder email a configurable number of days before expiry.
     */
    updateTrialing: async (input: UpdateTrialingInput): Promise<void> => {
      const body: BrevoUpsertContactBody = {
        email: input.email,
        updateEnabled: true,
        listIds: [listIds.trialing],
        attributes: {
          [attr('PLAN_TIER')]: input.tier,
          [attr('TRIAL_ENDS_AT')]: input.trialEndsAt.toISOString().split('T')[0],
        },
      }

      await brevoRequest('/contacts', apiKey, body)
    },

    /**
     * Updates the merchant's plan tier attribute after an upgrade or downgrade.
     *
     * Does not change list membership — plan tier changes do not move a merchant
     * between lifecycle segments. Called after a billing webhook confirms the
     * new subscription is active.
     */
    updatePlanTier: async (input: UpdatePlanTierInput): Promise<void> => {
      const body: BrevoUpsertContactBody = {
        email: input.email,
        updateEnabled: true,
        attributes: {
          [attr('PLAN_TIER')]: input.tier,
          [attr('STATUS')]: 'active',
        },
      }

      await brevoRequest('/contacts', apiKey, body)
    },
  }
}

/** Inferred type of the object returned by `createCrmClient`. */
export type CrmClient = ReturnType<typeof createCrmClient>
