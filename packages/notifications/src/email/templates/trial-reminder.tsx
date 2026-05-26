/**
 * Trial reminder email sent a configurable number of days before the trial expires.
 * Encourages the merchant to upgrade before paid features are restricted.
 * The send timing is driven by a Brevo time-based automation trigger on the
 * `TRIAL_ENDS_AT` contact attribute. Rendered server-side via `@react-email/render`.
 */
import { Body, Container, Head, Heading, Hr, Html, Preview, Text } from '@react-email/components'
import React from 'react'

type Props = {
  appName: string
  trialEndsAt: Date
  ownerName?: string
}

export function TrialReminderEmail({ appName, trialEndsAt, ownerName }: Props) {
  const greeting = ownerName ? `Hi ${ownerName},` : 'Hi there,'
  const formattedDate = trialEndsAt.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  return (
    <Html>
      <Head />
      <Preview>Your {appName} trial ends soon — upgrade to keep access</Preview>
      <Body style={{ backgroundColor: '#f9fafb', fontFamily: 'sans-serif' }}>
        <Container style={{ backgroundColor: '#ffffff', margin: '40px auto', maxWidth: '560px', padding: '32px' }}>
          <Heading style={{ color: '#111827', fontSize: '24px', marginBottom: '16px' }}>
            Your trial ends on {formattedDate}
          </Heading>
          <Text style={{ color: '#374151', fontSize: '16px', lineHeight: '24px' }}>
            {greeting}
          </Text>
          <Text style={{ color: '#374151', fontSize: '16px', lineHeight: '24px' }}>
            Your free trial of {appName} expires on <strong>{formattedDate}</strong>. After that date,
            access to paid features will be restricted.
          </Text>
          <Text style={{ color: '#374151', fontSize: '16px', lineHeight: '24px' }}>
            Upgrade your plan before the trial ends to keep everything running without interruption.
          </Text>
          <Hr style={{ borderColor: '#e5e7eb', margin: '24px 0' }} />
          <Text style={{ color: '#6b7280', fontSize: '14px' }}>
            You received this email because your store has an active trial of {appName}.
          </Text>
        </Container>
      </Body>
    </Html>
  )
}
