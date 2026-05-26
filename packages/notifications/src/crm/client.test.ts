import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn()
global.fetch = fetchMock

import { createCrmClient } from './client.js'

const OPTIONS = {
  apiKey: 'brevo-key',
  attributePrefix: 'DUPLICATOR',
  listIds: { active: 1, trialing: 2, churned: 3 },
}

describe('createCrmClient', () => {
  beforeEach(() => {
    fetchMock.mockResolvedValue({ ok: true } as Response)
  })

  afterEach(() => vi.clearAllMocks())

  describe('upsertActiveInstall', () => {
    it('posts to /contacts with active list and prefixed attributes', async () => {
      const client = createCrmClient(OPTIONS)
      await client.upsertActiveInstall({
        email: 'owner@store.com',
        isFirstInstall: true,
        installedAt: new Date('2026-05-08'),
      })

      expect(fetchMock).toHaveBeenCalledOnce()
      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toContain('/contacts')

      const body = JSON.parse(init.body)
      expect(body.email).toBe('owner@store.com')
      expect(body.updateEnabled).toBe(true)
      expect(body.listIds).toContain(1)
      expect(body.unlinkListIds).toContain(3)
      expect(body.attributes.DUPLICATOR_STATUS).toBe('active')
      expect(body.attributes.DUPLICATOR_INSTALLED_AT).toBe('2026-05-08')
      expect(body.attributes.DUPLICATOR_FIRST_INSTALL_AT).toBe('2026-05-08')
    })

    it('does not set FIRST_INSTALL_AT when isFirstInstall is false', async () => {
      const client = createCrmClient(OPTIONS)
      await client.upsertActiveInstall({
        email: 'owner@store.com',
        isFirstInstall: false,
        installedAt: new Date('2026-05-08'),
      })

      const body = JSON.parse(fetchMock.mock.calls[0][1].body)
      expect(body.attributes.DUPLICATOR_FIRST_INSTALL_AT).toBeUndefined()
    })
  })

  describe('markChurned', () => {
    it('sets STATUS=churned, adds to churned list, removes from active and trialing', async () => {
      const client = createCrmClient(OPTIONS)
      await client.markChurned({ email: 'owner@store.com', uninstalledAt: new Date('2026-05-08') })

      const body = JSON.parse(fetchMock.mock.calls[0][1].body)
      expect(body.attributes.DUPLICATOR_STATUS).toBe('churned')
      expect(body.listIds).toContain(3)
      expect(body.unlinkListIds).toContain(1)
      expect(body.unlinkListIds).toContain(2)
    })
  })

  describe('updateTrialing', () => {
    it('sets trial attributes and adds to trialing list', async () => {
      const client = createCrmClient(OPTIONS)
      await client.updateTrialing({
        email: 'owner@store.com',
        trialEndsAt: new Date('2026-06-01'),
        tier: 'pro',
      })

      const body = JSON.parse(fetchMock.mock.calls[0][1].body)
      expect(body.listIds).toContain(2)
      expect(body.attributes.DUPLICATOR_PLAN_TIER).toBe('pro')
      expect(body.attributes.DUPLICATOR_TRIAL_ENDS_AT).toBe('2026-06-01')
    })
  })

  describe('error handling', () => {
    it('throws on non-ok response without leaking email', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 400 } as Response)
      const client = createCrmClient(OPTIONS)

      let thrownError: Error | undefined
      try {
        await client.upsertActiveInstall({ email: 'secret@store.com', isFirstInstall: true, installedAt: new Date() })
      } catch (err) {
        thrownError = err as Error
      }

      expect(thrownError).toBeDefined()
      expect(thrownError?.message).toMatch(/status 400/)
      expect(thrownError?.message).not.toContain('secret@store.com')
    })
  })
})
