/**
 * Payment failed alert email sent when a BC billing webhook indicates the subscription
 * is `PAST_DUE`. Directs the merchant to update their payment method in the BC admin.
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

type PaymentFailedProps = {
  appName: string
  ownerName?: string
}

export function PaymentFailedEmail({ appName, ownerName }: PaymentFailedProps) {
  const greeting = ownerName ? `Hi ${ownerName},` : 'Hi there,'

  return (
    <Html>
      <Head />
      <Preview>Action required: payment failed for {appName}</Preview>
      <Body style={body}>
        <Container style={container}>
          <Heading style={heading}>Payment failed</Heading>
          <Text style={text}>{greeting}</Text>
          <Text style={text}>
            We were unable to process your payment for <strong>{appName}</strong>. Your subscription
            is currently past due.
          </Text>
          <Text style={text}>
            To keep access to paid features, please update your payment method in your
            BigCommerce admin panel under <strong>Apps &gt; {appName} &gt; Billing</strong>.
          </Text>
          <Text style={text}>
            If you need help, reply to this email and we&apos;ll assist you.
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
