/**
 * Trial started confirmation email sent when a merchant begins a free trial.
 * Includes the trial end date formatted as a long-form date string (e.g. "June 15, 2025").
 * Rendered server-side via `@react-email/render`.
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

type TrialStartedProps = {
  appName: string
  trialEndsAt: Date
  ownerName?: string
}

export function TrialStartedEmail({ appName, trialEndsAt, ownerName }: TrialStartedProps) {
  const greeting = ownerName ? `Hi ${ownerName},` : 'Hi there,'
  const endDate = trialEndsAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

  return (
    <Html>
      <Head />
      <Preview>Your {appName} trial has started</Preview>
      <Body style={body}>
        <Container style={container}>
          <Heading style={heading}>Your trial has started</Heading>
          <Text style={text}>{greeting}</Text>
          <Text style={text}>
            Your {appName} trial is now active. You have full access to all paid features
            until <strong>{endDate}</strong>.
          </Text>
          <Text style={text}>
            After your trial ends, you can subscribe to keep access. No action is required
            during the trial period.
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
