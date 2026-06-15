/**
 * @module channels
 * BigCommerce channel discovery boundary for Canvas V2. Fixture mode keeps
 * local development deterministic; production mode reads `/v3/channels`.
 */
import { BigCommerceApiTargetClient, type BigCommerceTargetClient } from './target-adapters';
import { CanvasRuntimeError, isBigCommerceRuntimeMode } from './runtime-mode';

export interface CanvasChannelSummary {
  id: number;
  name: string;
  siteUrl: string | null;
  status: string;
}

export interface CanvasChannelAdapter {
  listChannels(storeHash: string): Promise<CanvasChannelSummary[]>;
}

interface BigCommerceChannel {
  id: number;
  name?: string;
  site_url?: string;
  status?: string;
}

type BigCommerceChannelResponse = BigCommerceChannel[] | { data?: BigCommerceChannel[] };

const fixtureChannels: CanvasChannelSummary[] = [
  { id: 1, name: 'Primary Storefront', siteUrl: null, status: 'active' },
];

let fixtureChannelAdapter: FixtureCanvasChannelAdapter | null = null;

/** Extracts v2 array responses and v3 `{ data }` responses into one shape. */
function unwrapChannels(response: BigCommerceChannelResponse): BigCommerceChannel[] {
  return Array.isArray(response) ? response : response.data ?? [];
}

/** Local channel adapter for tests and no-token development. */
export class FixtureCanvasChannelAdapter implements CanvasChannelAdapter {
  async listChannels(_storeHash: string): Promise<CanvasChannelSummary[]> {
    return fixtureChannels;
  }
}

/** BigCommerce REST channel adapter for authenticated app sessions. */
export class BigCommerceChannelAdapter implements CanvasChannelAdapter {
  constructor(private readonly client: BigCommerceTargetClient) {}

  async listChannels(storeHash: string): Promise<CanvasChannelSummary[]> {
    const response = await this.client.request<BigCommerceChannelResponse>(storeHash, {
      method: 'GET',
      path: '/v3/channels?limit=250',
    });

    return unwrapChannels(response).map((channel) => ({
      id: channel.id,
      name: channel.name ?? `Channel ${channel.id}`,
      siteUrl: channel.site_url ?? null,
      status: channel.status ?? 'unknown',
    }));
  }
}

/** Returns the active channel adapter for the current runtime. */
export function getCanvasChannelAdapter(accessToken: string | null = null): CanvasChannelAdapter {
  if (isBigCommerceRuntimeMode()) {
    if (!accessToken) {
      throw new CanvasRuntimeError(401, 'BigCommerce live mode requires an authenticated store token.');
    }
    return new BigCommerceChannelAdapter(new BigCommerceApiTargetClient(async () => accessToken));
  }

  fixtureChannelAdapter ??= new FixtureCanvasChannelAdapter();
  return fixtureChannelAdapter;
}
