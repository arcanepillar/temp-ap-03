/**
 * Plan upgrade confirmation email sent after a merchant completes a BC billing checkout.
 * Shows the new plan tier and, when available, the next renewal date.
 * `currentPeriodEnd` is omitted for immediate-effect upgrades where BC does not
 * include a period end date in the webhook payload. Rendered via `@react-email/render`.
 */
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Text,
} from '@react-email/components'
import React from 'react'

type PlanUpgradedProps = {
  appName: string
  newTier: string
  currentPeriodEnd?: Date | null
  ownerName?: string
}

export function PlanUpgradedEmail({ appName, newTier, currentPeriodEnd, ownerName }: PlanUpgradedProps) {
  const greeting = ownerName ? `Hi ${ownerName},` : 'Hi there,'
  const tierLabel = newTier.charAt(0).toUpperCase() + newTier.slice(1)
  const renewalDate = currentPeriodEnd
    ? currentPeriodEnd.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null

  return (
    <Html>
      <Head />
      <Preview>You&apos;re now on the {tierLabel} plan for {appName}</Preview>
      <Body style={body}>
        <Container style={container}>
          <Heading style={heading}>You&apos;re now on {tierLabel}</Heading>
          <Text style={text}>{greeting}</Text>
          <Text style={text}>
            Your {appName} subscription has been upgraded to the <strong>{tierLabel} plan</strong>.
            All features are now active on your store.
          </Text>
          {renewalDate && (
            <Text style={text}>
              Your subscription renews on <strong>{renewalDate}</strong>.
            </Text>
          )}
          <Text style={text}>
            Thank you for subscribing — if you have any questions, reply to this email.
          </Text>
          <Hr style={hr} />
          <Text style={footer}>Arcane &amp; Pillar · BigCommerce apps</Text>
        </Container>
      </Body>
    </Html>
  )
}

const body = { backgroundColor: '#f9fafb', fontFamily: 'sans-serif' }
const container = { backgroundColor: '#ffffff', margin: '40px auto', padding: '40px', maxWidth: '560px', borderRadius: '8px' }
const heading = { fontSize: '22px', fontWeight: '600', color: '#111827', marginBottom: '16px' }
const text = { fontSize: '15px', lineHeight: '1.6', color: '#374151', margin: '12px 0' }
const hr = { borderColor: '#e5e7eb', margin: '28px 0' }
const footer = { fontSize: '12px', color: '#9ca3af' }
