import { afterEach, describe, expect, it, vi } from 'vitest'

import { createPlatformClient, PlatformClientError } from './index.js'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('@arcane/platform-client', () => {
  it('sends bearer auth and JSON body for install upserts', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          install: {
            accessTokenEncrypted: null,
            appSlug: 'duplicator',
            installedAt: null,
            lastOpenedAt: null,
            scopes: ['store_v2_content'],
            status: 'installed',
            storeHash: 'abc123',
            uninstalledAt: null,
          },
        }),
        {
          headers: { 'content-type': 'application/json' },
          status: 200,
        },
      ),
    )
    const client = createPlatformClient({
      baseUrl: 'http://localhost:4020/',
      token: 'service-token',
    })

    await expect(
      client.upsertInstall('duplicator', 'abc123', {
        scopes: ['store_v2_content'],
        status: 'installed',
      }),
    ).resolves.toEqual({
      install: {
        accessTokenEncrypted: null,
        appSlug: 'duplicator',
        installedAt: null,
        lastOpenedAt: null,
        scopes: ['store_v2_content'],
        status: 'installed',
        storeHash: 'abc123',
        uninstalledAt: null,
      },
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:4020/installs/duplicator/abc123',
      expect.objectContaining({
        body: JSON.stringify({
          scopes: ['store_v2_content'],
          status: 'installed',
        }),
        headers: expect.any(Headers),
        method: 'PUT',
        signal: expect.any(AbortSignal),
      }),
    )

    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers
    expect(headers.get('authorization')).toBe('Bearer service-token')
    expect(headers.get('content-type')).toBe('application/json')
  })

  it('throws typed errors for non-2xx responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'unauthorized' }), {
        headers: { 'content-type': 'application/json' },
        status: 401,
      }),
    )
    const client = createPlatformClient({
      baseUrl: 'http://localhost:4020',
      token: 'bad-token',
    })

    await expect(client.getStore('abc123')).rejects.toMatchObject({
      body: { error: 'unauthorized' },
      status: 401,
    } satisfies Partial<PlatformClientError>)
  })

  it('fetches safe store context for an app', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          context: {
            eligibleCampaignKeys: ['cross_sell:widgets'],
            installedApps: [],
            missingApps: ['widgets'],
            store: {
              id: 'store-abc123',
              ownerEmail: null,
              platform: 'bigcommerce',
              storeHash: 'abc123',
              storeName: null,
              storeUrl: null,
            },
            subscriptions: [],
          },
        }),
        {
          headers: { 'content-type': 'application/json' },
          status: 200,
        },
      ),
    )
    const client = createPlatformClient({
      baseUrl: 'http://localhost:4020',
      token: 'service-token',
    })

    await expect(client.getStoreContext('abc123', 'duplicator')).resolves.toMatchObject({
      context: {
        eligibleCampaignKeys: ['cross_sell:widgets'],
        missingApps: ['widgets'],
      },
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:4020/stores/abc123/context?currentApp=duplicator',
      expect.objectContaining({
        headers: expect.any(Headers),
      }),
    )
  })
})
