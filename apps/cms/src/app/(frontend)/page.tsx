/**
 * CMS splash / landing page rendered at the root path `/`.
 *
 * This page is not part of the marketing website — it is a lightweight entry
 * point for internal team members. It detects the current session from the
 * request headers so it can personalise the heading, then links straight to
 * the Payload admin panel.
 *
 * `payload.auth({ headers })` resolves the user from the Payload session cookie
 * without requiring a separate API call — it reads directly from the Payload
 * instance which is already initialised in the same process.
 */
import { headers as getHeaders } from 'next/headers.js'
import { getPayload } from 'payload'
import React from 'react'

import config from '@/payload.config'
import './styles.css'

export default async function HomePage() {
  const headers = await getHeaders()
  const payloadConfig = await config
  const payload = await getPayload({ config: payloadConfig })
  // Resolve the logged-in user from the request session cookie.
  const { user } = await payload.auth({ headers })

  return (
    <div className="home">
      <div className="content">
        <p className="eyebrow">Arcane & Pillar</p>
        {!user && <h1>Internal content management</h1>}
        {user && <h1>Welcome back, {user.email}</h1>}
        <p className="summary">
          Payload CMS for website content, app dashboard copy, changelog entries, and media.
        </p>
        <div className="links">
          <a className="admin" href={payloadConfig.routes.admin}>
            Go to admin panel
          </a>
        </div>
      </div>
    </div>
  )
}
