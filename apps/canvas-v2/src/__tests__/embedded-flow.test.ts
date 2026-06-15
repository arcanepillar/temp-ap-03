import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app';

const trustedOrigin = 'https://canvas-v2.test';

/** Headers used by the embedded shell when posting back into the Hono API. */
function jsonHeaders() {
  return {
    'content-type': 'application/json',
    origin: trustedOrigin,
  };
}

/** Creates an isolated local app instance for embedded smoke coverage. */
function createEmbeddedSmokeApp() {
  process.env.AUTH_CALLBACK = `${trustedOrigin}/api/auth/callback`;
  process.env.CANVAS_V2_DEV_STORE_HASH = `t${crypto.randomUUID().replaceAll('-', '').slice(0, 9)}`;
  delete process.env.CANVAS_V2_DEV_PLAN_TIER;
  return createApp({ clientDistDir: '/tmp/canvas-v2-embedded-smoke' });
}

describe('Canvas V2 embedded smoke flow', () => {
  it('covers target picker, draft, publish, reload, preview metadata, media, blocks, and billing sync', async () => {
    const app = createEmbeddedSmokeApp();

    const channelsResponse = await app.request('/api/channels');
    const channels = await channelsResponse.json() as Array<{ id: number; name: string }>;
    expect(channels).toEqual([{ id: 1, name: 'Primary Storefront', siteUrl: null, status: 'active' }]);

    const targetsResponse = await app.request('/api/targets?channelId=1');
    const targets = await targetsResponse.json() as Array<{ kind: string; name: string; previewUrl: string | null; ref: string }>;
    const target = targets.find((item) => item.kind === 'content_page' && item.ref === '101');
    expect(target).toMatchObject({ name: 'About Us', previewUrl: '/about-us/' });

    const initialProjectResponse = await app.request('/api/projects/content_page/101?channelId=1');
    const initialProject = await initialProjectResponse.json() as { draft: unknown; project: unknown; target: { previewUrl: string | null } };
    expect(initialProject).toMatchObject({
      draft: null,
      project: null,
      target: { previewUrl: '/about-us/' },
    });

    const draftPayload = {
      css: '.hero{color:red}',
      html: '<section class="hero">Draft</section>',
      projectData: { pages: [{ id: 'draft' }] },
    };
    const draftResponse = await app.request('/api/projects/content_page/101/draft?channelId=1', {
      body: JSON.stringify({ compiled: draftPayload }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    expect(draftResponse.status).toBe(200);

    const draftLoadResponse = await app.request('/api/projects/content_page/101?channelId=1');
    const draftLoad = await draftLoadResponse.json() as { draft: { projectData: Record<string, unknown> } | null };
    expect(draftLoad.draft?.projectData).toEqual({ pages: [{ id: 'draft' }] });

    const publishPayload = {
      css: '.hero{color:blue}',
      html: '<section class="hero">Published</section>',
      projectData: { pages: [{ id: 'published' }] },
    };
    const publishResponse = await app.request('/api/projects/content_page/101/publish?channelId=1', {
      body: JSON.stringify({ compiled: publishPayload }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const published = await publishResponse.json() as {
      projectId: string;
      quality: { score: number };
      revision: number;
      targetWrite: { previewUrl: string | null };
    };
    expect(publishResponse.status).toBe(200);
    expect(published).toMatchObject({
      quality: { score: 100 },
      revision: 1,
      targetWrite: { previewUrl: '/about-us/' },
    });
    expect(published.projectId).toMatch(/^proj_/);

    const reloadResponse = await app.request('/api/projects/content_page/101/draft?channelId=1', {
      headers: jsonHeaders(),
      method: 'DELETE',
    });
    expect(reloadResponse.status).toBe(200);

    const publishedLoadResponse = await app.request('/api/projects/content_page/101?channelId=1');
    const publishedLoad = await publishedLoadResponse.json() as {
      draft: unknown;
      project: { projectData: Record<string, unknown>; revision: number } | null;
    };
    expect(publishedLoad.draft).toBeNull();
    expect(publishedLoad.project).toMatchObject({
      projectData: { pages: [{ id: 'published' }] },
      revision: 1,
    });

    const blockResponse = await app.request('/api/custom-blocks', {
      body: JSON.stringify({
        name: 'Smoke Block',
        payload: {
          css: '.smoke{}',
          html: '<section class="smoke">Block</section>',
          projectData: { type: 'block' },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const block = await blockResponse.json() as { id: string; name: string };
    expect(block).toMatchObject({ name: 'Smoke Block' });

    const blockDetailResponse = await app.request(`/api/custom-blocks/${block.id}`);
    const blockDetail = await blockDetailResponse.json() as { payload: { html: string } };
    expect(blockDetail.payload.html).toBe('<section class="smoke">Block</section>');

    const mediaIntentResponse = await app.request('/api/media/presign', {
      body: JSON.stringify({
        contentType: 'image/png',
        filename: 'Smoke.png',
        size: 3,
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const mediaIntent = await mediaIntentResponse.json() as { asset: { id: string }; headers: Record<string, string>; uploadUrl: string };
    const uploadResponse = await app.request(mediaIntent.uploadUrl, {
      body: new Uint8Array([1, 2, 3]),
      headers: { ...jsonHeaders(), ...mediaIntent.headers },
      method: 'PUT',
    });
    expect(uploadResponse.status).toBe(200);

    const completeResponse = await app.request(`/api/media/${mediaIntent.asset.id}/complete`, {
      headers: jsonHeaders(),
      method: 'POST',
    });
    const completed = await completeResponse.json() as { publicUrl: string | null; status: string };
    expect(completed.status).toBe('ready');
    expect(completed.publicUrl).toContain('/api/media/dev-object/');

    const billingCheckoutResponse = await app.request('/api/billing/checkout', {
      body: JSON.stringify({ tier: 'growth' }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const checkout = await billingCheckoutResponse.json() as { devMode: boolean; tier: string };
    expect(checkout).toMatchObject({ devMode: true, tier: 'growth' });

    const webhookResponse = await app.request('/api/billing/webhook', {
      body: JSON.stringify({
        productLevel: 'growth',
        status: 'ACTIVE',
        storeHash: process.env.CANVAS_V2_DEV_STORE_HASH,
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });
    expect(webhookResponse.status).toBe(200);

    const planResponse = await app.request('/api/plan?channelId=1');
    const plan = await planResponse.json() as { tier: string; targets: Array<{ currentCount: number; kind: string }> };
    expect(plan.tier).toBe('growth');
    expect(plan.targets.find((item) => item.kind === 'content_page')).toMatchObject({ currentCount: 1 });
  });
});
