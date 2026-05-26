import { describe, expect, it } from 'vitest'

import { createApp } from './app.js'
import { hashToken } from './middleware/service-auth.js'
import { MemoryPlatformRepository } from './repositories/memory-platform-repository.js'

describe('Platform API app', () => {
  it('serves service metadata at the root', async () => {
    const app = createApp()

    const response = await app.request('/')

    await expect(response.json()).resolves.toEqual({
      ok: true,
      service: 'platform-api',
      endpoints: {
        billingEvents: '/billing-events',
        channels: '/channels/:appSlug/:storeHash',
        health: '/healthz',
        stores: '/stores/:storeHash',
        storeContext: '/stores/:storeHash/context?currentApp=duplicator',
        storeSubscription: '/stores/:storeHash/subscription?app=duplicator',
        install: '/installs/:appSlug/:storeHash',
        uninstall: '/installs/:appSlug/:storeHash/uninstall',
        subscription: '/subscriptions/:appSlug/:storeHash',
      },
    })
    expect(response.status).toBe(200)
  })

  it('serves health checks without service auth', async () => {
    const app = createApp()

    const response = await app.request('/healthz')

    await expect(response.json()).resolves.toEqual({
      ok: true,
      service: 'platform-api',
    })
    expect(response.status).toBe(200)
  })

  it('rejects protected routes without a bearer token', async () => {
    const app = createApp({ tokenHashes: [hashToken('secret-token')] })

    const response = await app.request('/stores/abc123')

    await expect(response.json()).resolves.toEqual({
      error: 'unauthorized',
    })
    expect(response.status).toBe(401)
  })

  it('rejects protected routes when no service tokens are configured', async () => {
    const app = createApp({ tokenHashes: [] })

    const response = await app.request('/stores/abc123', {
      headers: {
        Authorization: 'Bearer secret-token',
      },
    })

    await expect(response.json()).resolves.toEqual({
      error: 'service_auth_not_configured',
    })
    expect(response.status).toBe(503)
  })

  it('allows protected routes with a configured bearer token', async () => {
    const repository = new MemoryPlatformRepository()
    await repository.upsertInstall({
      appSlug: 'duplicator',
      ownerEmail: 'owner@example.com',
      storeHash: 'abc123',
      storeName: 'Example Store',
      storeUrl: 'https://store.example.com',
    })
    const app = createApp({
      repository,
      tokenHashes: [hashToken('secret-token')],
    })

    const response = await app.request('/stores/abc123', {
      headers: {
        Authorization: 'Bearer secret-token',
      },
    })

    await expect(response.json()).resolves.toEqual({
      store: {
        id: 'store-abc123',
        ownerEmail: 'owner@example.com',
        platform: 'bigcommerce',
        storeHash: 'abc123',
        storeName: 'Example Store',
        storeUrl: 'https://store.example.com',
      },
    })
    expect(response.status).toBe(200)
  })

  it('upserts install and subscription context', async () => {
    const app = createApp({
      repository: new MemoryPlatformRepository(),
      tokenHashes: [hashToken('secret-token')],
    })
    const headers = {
      Authorization: 'Bearer secret-token',
      'Content-Type': 'application/json',
    }

    const installResponse = await app.request('/installs/duplicator/abc123', {
      body: JSON.stringify({
        appName: 'Duplicator',
        installedAt: '2026-05-04T00:00:00.000Z',
        scopes: ['store_v2_content'],
        status: 'installed',
        storeName: 'Example Store',
      }),
      headers,
      method: 'PUT',
    })

    expect(installResponse.status).toBe(200)
    await expect(installResponse.json()).resolves.toMatchObject({
      install: {
        appSlug: 'duplicator',
        scopes: ['store_v2_content'],
        status: 'installed',
        storeHash: 'abc123',
      },
    })

    const subscriptionResponse = await app.request('/subscriptions/duplicator/abc123', {
      body: JSON.stringify({
        currentPeriodEnd: '2026-06-04T00:00:00.000Z',
        planId: 'pro',
        productLevel: 'pro',
        status: 'active',
      }),
      headers,
      method: 'PUT',
    })

    expect(subscriptionResponse.status).toBe(200)
    await expect(subscriptionResponse.json()).resolves.toMatchObject({
      subscription: {
        appSlug: 'duplicator',
        currentPeriodEnd: '2026-06-04T00:00:00.000Z',
        planId: 'pro',
        productLevel: 'pro',
        status: 'active',
        storeHash: 'abc123',
      },
    })

    const lookupResponse = await app.request('/stores/abc123/subscription?app=duplicator', {
      headers,
    })

    expect(lookupResponse.status).toBe(200)
    await expect(lookupResponse.json()).resolves.toMatchObject({
      subscription: {
        appSlug: 'duplicator',
        planId: 'pro',
        status: 'active',
        storeHash: 'abc123',
      },
    })
  })

  it('returns store context with missing app campaign keys', async () => {
    const repository = new MemoryPlatformRepository()
    await repository.upsertInstall({
      appSlug: 'duplicator',
      installedAt: new Date('2026-05-04T00:00:00.000Z'),
      ownerEmail: 'owner@example.com',
      status: 'installed',
      storeHash: 'abc123',
    })
    await repository.upsertSubscription({
      appSlug: 'duplicator',
      productLevel: 'pro',
      status: 'active',
      storeHash: 'abc123',
    })
    const app = createApp({
      repository,
      tokenHashes: [hashToken('secret-token')],
    })

    const response = await app.request('/stores/abc123/context?currentApp=duplicator', {
      headers: {
        Authorization: 'Bearer secret-token',
      },
    })

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      context: {
        eligibleCampaignKeys: ['cross_sell:widgets'],
        installedApps: [
          {
            appSlug: 'duplicator',
            status: 'installed',
            storeHash: 'abc123',
          },
        ],
        missingApps: ['widgets'],
        subscriptions: [
          {
            appSlug: 'duplicator',
            productLevel: 'pro',
            status: 'active',
            storeHash: 'abc123',
          },
        ],
      },
    })
  })
})
