import { beforeEach, describe, expect, it, vi } from 'vitest'

const { sendMock, renderMock } = vi.hoisted(() => ({
  sendMock: vi.fn().mockResolvedValue({ data: { id: 'msg-1' }, error: null }),
  renderMock: vi.fn().mockResolvedValue('<html>email</html>'),
}))

vi.mock('resend', () => ({
  // Must use class (not arrow function) so `new Resend()` works
  Resend: class {
    emails = { send: sendMock }
  },
}))

vi.mock('@react-email/render', () => ({ render: renderMock }))

vi.mock('react', () => ({ default: { createElement: vi.fn() }, createElement: vi.fn() }))

// Mock all template modules
vi.mock('./templates/welcome.js', () => ({ WelcomeEmail: vi.fn() }))
vi.mock('./templates/goodbye.js', () => ({ GoodbyeEmail: vi.fn() }))
vi.mock('./templates/trial-started.js', () => ({ TrialStartedEmail: vi.fn() }))
vi.mock('./templates/plan-upgraded.js', () => ({ PlanUpgradedEmail: vi.fn() }))
vi.mock('./templates/payment-failed.js', () => ({ PaymentFailedEmail: vi.fn() }))
vi.mock('./templates/subscription-cancelled.js', () => ({ SubscriptionCancelledEmail: vi.fn() }))

import { createEmailClient } from './client.js'

describe('createEmailClient', () => {
  beforeEach(() => vi.clearAllMocks())

  describe('sendWelcome', () => {
    it('sends with correct subject and recipient', async () => {
      const client = createEmailClient({ apiKey: 'key', from: 'from@test.com' })
      await client.sendWelcome({ to: 'owner@store.com', appName: 'Duplicator' })

      expect(sendMock).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'from@test.com',
          to: 'owner@store.com',
          subject: 'Welcome to Duplicator',
        }),
      )
    })
  })

  describe('sendGoodbye', () => {
    it('sends with correct subject', async () => {
      const client = createEmailClient({ apiKey: 'key', from: 'from@test.com' })
      await client.sendGoodbye({ to: 'owner@store.com', appName: 'Widgets' })

      expect(sendMock).toHaveBeenCalledWith(
        expect.objectContaining({ subject: 'Widgets has been uninstalled' }),
      )
    })
  })

  describe('sendTrialStarted', () => {
    it('sends with correct subject', async () => {
      const client = createEmailClient({ apiKey: 'key', from: 'from@test.com' })
      await client.sendTrialStarted({
        to: 'owner@store.com',
        appName: 'Duplicator',
        trialEndsAt: new Date('2026-06-01'),
      })

      expect(sendMock).toHaveBeenCalledWith(
        expect.objectContaining({ subject: 'Your Duplicator trial has started' }),
      )
    })
  })

  describe('sendPlanUpgraded', () => {
    it('capitalises the tier name in the subject', async () => {
      const client = createEmailClient({ apiKey: 'key', from: 'from@test.com' })
      await client.sendPlanUpgraded({ to: 'owner@store.com', appName: 'Duplicator', newTier: 'pro' })

      expect(sendMock).toHaveBeenCalledWith(
        expect.objectContaining({ subject: "You're now on the Pro plan for Duplicator" }),
      )
    })
  })

  describe('error handling', () => {
    it('propagates send errors so callers can fire-and-forget with .catch()', async () => {
      sendMock.mockRejectedValueOnce(new Error('network error'))
      const client = createEmailClient({ apiKey: 'key', from: 'from@test.com' })

      await expect(
        client.sendWelcome({ to: 'owner@store.com', appName: 'Duplicator' }),
      ).rejects.toThrow('network error')
    })
  })
})
