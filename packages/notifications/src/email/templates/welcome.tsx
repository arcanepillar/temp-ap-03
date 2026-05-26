/**
 * Post-install welcome email sent to the store owner after the app is installed.
 * Rendered server-side to HTML via `@react-email/render` before dispatch through Resend.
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

type WelcomeProps = {
  appName: string
  ownerName?: string
}

export function WelcomeEmail({ appName, ownerName }: WelcomeProps) {
  const greeting = ownerName ? `Hi ${ownerName},` : 'Hi there,'

  return (
    <Html>
      <Head />
      <Preview>Welcome to {appName} — you&apos;re all set</Preview>
      <Body style={body}>
        <Container style={container}>
          <Heading style={heading}>Welcome to {appName}</Heading>
          <Text style={text}>{greeting}</Text>
          <Text style={text}>
            Thanks for installing {appName}. You&apos;re on the free plan — explore the app from
            your BigCommerce admin panel whenever you&apos;re ready.
          </Text>
          <Text style={text}>
            If you have any questions, reply to this email and we&apos;ll help you out.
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
