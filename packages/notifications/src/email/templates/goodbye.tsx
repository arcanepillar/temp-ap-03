/**
 * Uninstall confirmation email sent to the store owner after the app is removed.
 * Reassures the merchant that data is cleared but billing history is retained
 * so re-installs are possible. Rendered server-side via `@react-email/render`.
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

type GoodbyeProps = {
  appName: string
  ownerName?: string
}

export function GoodbyeEmail({ appName, ownerName }: GoodbyeProps) {
  const greeting = ownerName ? `Hi ${ownerName},` : 'Hi there,'

  return (
    <Html>
      <Head />
      <Preview>{appName} has been uninstalled from your store</Preview>
      <Body style={body}>
        <Container style={container}>
          <Heading style={heading}>{appName} has been uninstalled</Heading>
          <Text style={text}>{greeting}</Text>
          <Text style={text}>
            We noticed you&apos;ve removed {appName} from your store. Your data has been
            cleared, but your billing history is retained in case you reinstall.
          </Text>
          <Text style={text}>
            If this was a mistake or you&apos;d like to share feedback, just reply to this email.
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
