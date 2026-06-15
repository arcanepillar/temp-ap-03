import { afterEach, describe, expect, it } from 'vitest';
import { BigCommerceChannelAdapter, FixtureCanvasChannelAdapter, getCanvasChannelAdapter } from '../channels';
import type { BigCommerceRequestInput, BigCommerceTargetClient } from '../target-adapters';

class RecordingTargetClient implements BigCommerceTargetClient {
  requests: BigCommerceRequestInput[] = [];

  constructor(private readonly response: unknown) {}

  async request<T>(_storeHash: string, input: BigCommerceRequestInput): Promise<T> {
    this.requests.push(input);
    return this.response as T;
  }
}

describe('Canvas V2 channel adapters', () => {
  const originalTargetAdapter = process.env.CANVAS_V2_TARGET_ADAPTER;

  afterEach(() => {
    if (originalTargetAdapter === undefined) {
      delete process.env.CANVAS_V2_TARGET_ADAPTER;
    } else {
      process.env.CANVAS_V2_TARGET_ADAPTER = originalTargetAdapter;
    }
  });

  it('returns the fixture storefront channel for local development', async () => {
    const adapter = new FixtureCanvasChannelAdapter();

    await expect(adapter.listChannels('devstore')).resolves.toEqual([
      { id: 1, name: 'Primary Storefront', siteUrl: null, status: 'active' },
    ]);
  });

  it('normalizes BigCommerce channel responses', async () => {
    const client = new RecordingTargetClient({
      data: [
        { id: 1, name: 'Main', site_url: 'https://store.test', status: 'active' },
        { id: 2 },
      ],
    });
    const adapter = new BigCommerceChannelAdapter(client);

    await expect(adapter.listChannels('abc123')).resolves.toEqual([
      { id: 1, name: 'Main', siteUrl: 'https://store.test', status: 'active' },
      { id: 2, name: 'Channel 2', siteUrl: null, status: 'unknown' },
    ]);
    expect(client.requests).toEqual([{ method: 'GET', path: '/v3/channels?limit=250' }]);
  });

  it('does not fall back to fixture channels when live mode lacks a store token', () => {
    process.env.CANVAS_V2_TARGET_ADAPTER = 'bigcommerce';

    expect(() => getCanvasChannelAdapter(null)).toThrow('BigCommerce live mode requires an authenticated store token.');
  });
});
