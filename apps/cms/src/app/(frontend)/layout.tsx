/**
 * Root layout for the CMS frontend route group `(frontend)`.
 *
 * Payload 3.x exposes a thin Next.js app alongside the admin panel. The
 * `(frontend)` route group covers the public-facing splash page rendered at `/`.
 * The `(payload)` route group (at `/admin` and `/api`) is handled separately
 * by Payload's own layout.
 *
 * This layout is intentionally minimal — it is not the marketing website.
 */
import React from 'react'
import './styles.css'

export const metadata = {
  description: 'Internal Payload CMS for Arcane & Pillar website and BigCommerce app content.',
  title: 'Arcane & Pillar CMS',
}

/**
 * Wraps CMS frontend pages in a bare HTML shell.
 * No navigation or brand chrome — this is an internal tool, not a public site.
 */
export default async function RootLayout(props: { children: React.ReactNode }) {
  const { children } = props

  return (
    <html lang="en">
      <body>
        <main>{children}</main>
      </body>
    </html>
  )
}
