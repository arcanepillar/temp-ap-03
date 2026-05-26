/**
 * Brevo list IDs for the three merchant lifecycle segments.
 *
 * Each segment maps to a Brevo contact list used for targeted email campaigns.
 * Contacts are moved between lists as their subscription status changes (e.g.
 * trialing → active → churned).
 */
export type CrmListIds = {
  active: number
  churned: number
  trialing: number
}

/**
 * Constructor options for the Brevo CRM client.
 *
 * `attributePrefix` scopes all contact attributes to the app (e.g. `'DUPLICATOR'`),
 * allowing multiple apps to write CRM data for the same merchant without
 * colliding on attribute names (e.g. `DUPLICATOR_STATUS` vs `WIDGETS_STATUS`).
 */
export type CrmClientOptions = {
  apiKey: string
  attributePrefix: string
  listIds: CrmListIds
}

/**
 * Input for recording a new or returning active install in Brevo.
 *
 * `isFirstInstall` controls whether `FIRST_INSTALL_AT` is set — that attribute
 * should never be overwritten after the initial install so returning installs
 * do not reset the original date.
 */
export type UpsertActiveInstallInput = {
  email: string
  isFirstInstall: boolean
  installedAt: Date
  ownerName?: string
}

/** Input for marking a merchant as churned after an uninstall event. */
export type MarkChurnedInput = {
  email: string
  uninstalledAt: Date
}

/** Input for recording a trial start and moving the contact to the trialing segment. */
export type UpdateTrialingInput = {
  email: string
  trialEndsAt: Date
  tier: string
}

/** Input for updating a merchant's plan tier attribute in Brevo after an upgrade or downgrade. */
export type UpdatePlanTierInput = {
  email: string
  tier: string
}
