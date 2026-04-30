import { headers as getHeaders } from 'next/headers.js'
import { getPayload } from 'payload'
import React from 'react'

import config from '@/payload.config'
import './styles.css'

export default async function HomePage() {
  const headers = await getHeaders()
  const payloadConfig = await config
  const payload = await getPayload({ config: payloadConfig })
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
