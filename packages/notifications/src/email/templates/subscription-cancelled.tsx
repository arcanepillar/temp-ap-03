/**
 * Subscription cancelled confirmation email sent after a cancellation is confirmed
 * by a BC billing webhook. Informs the merchant they have been moved to the free plan
 * and invites feedback. Rendered server-side via `@react-email/render`.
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

type SubscriptionCancelledProps = {
  appName: string
  ownerName?: string
}

export function SubscriptionCancelledEmail({ appName, ownerName }: SubscriptionCancelledProps) {
  const greeting = ownerName ? `Hi ${ownerName},` : 'Hi there,'

  return (
    <Html>
      <Head />
      <Preview>Your {appName} subscription has been cancelled</Preview>
      <Body style={body}>
        <Container style={container}>
          <Heading style={heading}>Subscription cancelled</Heading>
          <Text style={text}>{greeting}</Text>
          <Text style={text}>
            Your <strong>{appName}</strong> subscription has been cancelled. You&apos;ve been
            moved to the free plan — your store data is intact and you can continue using
            free features.
          </Text>
          <Text style={text}>
            If you&apos;d like to resubscribe or share feedback about why you cancelled,
            reply to this email.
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
