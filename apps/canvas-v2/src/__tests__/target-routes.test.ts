import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildCanvasMarker } from '@arcane/canvas-editor';
import { getCanvasTargetAdapter } from '../../lib/target-adapters';
import { createApp } from '../server/app';

const trustedOrigin = 'https://canvas-v2.test';

/** Builds the fetch headers required by the embedded-app CSRF guard. */
function jsonHeaders() {
  return {
    'content-type': 'application/json',
    origin: trustedOrigin,
  };
}

/** Creates a route-test app with a unique dev store hash for memory storage. */
function createRouteTestApp() {
  process.env.AUTH_CALLBACK = `${trustedOrigin}/api/auth/callback`;
  process.env.CANVAS_V2_DEV_STORE_HASH = `t${crypto.randomUUID().replaceAll('-', '').slice(0, 9)}`;
  delete process.env.CANVAS_V2_DEV_PLAN_TIER;
  return createApp({ clientDistDir: '/tmp/canvas-v2-route-tests' });
}

describe('Canvas V2 target routes', () => {
  const originalAuthCallback = process.env.AUTH_CALLBACK;
  const originalStoreHash = process.env.CANVAS_V2_DEV_STORE_HASH;
  const originalPlanTier = process.env.CANVAS_V2_DEV_PLAN_TIER;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    process.env.AUTH_CALLBACK = originalAuthCallback;
    process.env.CANVAS_V2_DEV_STORE_HASH = originalStoreHash;
    if (originalPlanTier === undefined) {
      delete process.env.CANVAS_V2_DEV_PLAN_TIER;
    } else {
      process.env.CANVAS_V2_DEV_PLAN_TIER = originalPlanTier;
    }
  });

  it('lists channels through the active channel adapter', async () => {
    const app = createRouteTestApp();
    const response = await app.request('/api/channels');
    const channels = await response.json() as Array<{ id: number; name: string; status: string }>;

    expect(response.status).toBe(200);
    expect(channels).toEqual([{ id: 1, name: 'Primary Storefront', siteUrl: null, status: 'active' }]);
  });

  it('returns plan quota usage for the selected channel', async () => {
    const app = createRouteTestApp();
    process.env.CANVAS_V2_DEV_PLAN_TIER = 'starter';
    await app.request('/api/projects/content_page/101/publish?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '.page{}',
          html: '<section class="page">One</section>',
          projectData: { pages: [{ id: 'one' }] },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    await app.request('/api/media/presign', {
      body: JSON.stringify({
        contentType: 'image/png',
        filename: 'Hero.png',
        size: 2048,
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });

    const response = await app.request('/api/plan?channelId=1');
    const plan = await response.json() as {
      media: { currentBytes: number; limitBytes: number };
      targets: Array<{ currentCount: number; kind: string; limit: number | null }>;
      tier: string;
    };

    expect(response.status).toBe(200);
    expect(plan.tier).toBe('starter');
    expect(plan.media.currentBytes).toBe(2048);
    expect(plan.targets.find((target) => target.kind === 'content_page')).toMatchObject({
      currentCount: 1,
      limit: 5,
    });
    expect(plan.targets.find((target) => target.kind === 'product')).toMatchObject({
      currentCount: 0,
      limit: 10,
    });
  });

  it('persists app shell settings for the current store', async () => {
    const app = createRouteTestApp();
    const saveResponse = await app.request('/api/settings', {
      body: JSON.stringify({
        defaultChannelId: 1,
        fonts: [{ family: 'Montserrat', stylesheetUrl: 'https://fonts.googleapis.com/css2?family=Montserrat' }],
        themeMode: 'dark',
      }),
      headers: jsonHeaders(),
      method: 'PUT',
    });
    const loadResponse = await app.request('/api/settings');
    const settings = await loadResponse.json() as { defaultChannelId: number | null; fonts: unknown[]; themeMode: string };

    expect(saveResponse.status).toBe(200);
    expect(settings).toEqual({
      defaultChannelId: 1,
      fonts: [{ family: 'Montserrat', stylesheetUrl: 'https://fonts.googleapis.com/css2?family=Montserrat' }],
      themeMode: 'dark',
    });
  });

  it('lists component binding options for the current channel', async () => {
    const app = createRouteTestApp();
    const response = await app.request('/api/bindings?channelId=1');
    const bindings = await response.json() as Array<{ kind: string; label: string; ref: string }>;

    expect(response.status).toBe(200);
    expect(bindings).toEqual(expect.arrayContaining([
      { kind: 'product', label: 'Sample Product', ref: '205', url: '/sample-product/' },
      { kind: 'brand', label: 'Fixture Brand', ref: '33', url: '/brands/fixture-brand/' },
    ]));
  });

  it('loads and saves target metadata through the target adapter', async () => {
    const app = createRouteTestApp();
    const saveResponse = await app.request('/api/projects/content_page/101/metadata?channelId=1', {
      body: JSON.stringify({
        metaDescription: 'About page description',
        metaTitle: 'About Arcane',
        pageTitle: 'About Arcane & Pillar',
        path: '/about-arcane/',
        searchVisible: true,
        visible: true,
      }),
      headers: jsonHeaders(),
      method: 'PUT',
    });
    const saved = await saveResponse.json() as { metaDescription: string; metaTitle: string; pageTitle: string; path: string };
    const targetResponse = await app.request('/api/projects/content_page/101?channelId=1');
    const loaded = await targetResponse.json() as { target: { name: string; previewUrl: string }; targetMetadata: typeof saved };

    expect(saveResponse.status).toBe(200);
    expect(saved).toMatchObject({
      metaDescription: 'About page description',
      metaTitle: 'About Arcane',
      pageTitle: 'About Arcane & Pillar',
      path: '/about-arcane/',
    });
    expect(loaded.target.name).toBe('About Arcane & Pillar');
    expect(loaded.target.previewUrl).toBe('/about-arcane/');
    expect(loaded.targetMetadata).toMatchObject(saved);
  });

  it('reports non-secret BigCommerce live-readiness checks', async () => {
    const app = createRouteTestApp();
    const response = await app.request('/api/live-readiness');
    const report = await response.json() as {
      checks: Array<{ key: string; ok: boolean }>;
      mode: string;
      readyForBigCommerceSmoke: boolean;
    };

    expect(response.status).toBe(200);
    expect(report.mode).toBe('fixture');
    expect(report.readyForBigCommerceSmoke).toBe(false);
    expect(report.checks.some((check) => check.key === 'target-adapter' && !check.ok)).toBe(true);
  });

  it('saves a draft and returns it when loading the target', async () => {
    const app = createRouteTestApp();
    const draftResponse = await app.request('/api/projects/content_page/101/draft?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '.hero{}',
          html: '<section class="hero">Draft</section>',
          projectData: { pages: [{ id: 'draft' }] },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const loadResponse = await app.request('/api/projects/content_page/101?channelId=1');
    const loaded = await loadResponse.json() as { draft: { key: string; projectData: Record<string, unknown> } | null };

    expect(draftResponse.status).toBe(200);
    expect(loaded.draft?.key).toContain('/drafts/channel_1/content_page/101.json');
    expect(loaded.draft?.projectData).toEqual({ pages: [{ id: 'draft' }] });
  });

  it('enriches target rows with Canvas draft and published state', async () => {
    const app = createRouteTestApp();
    await app.request('/api/projects/content_page/101/publish?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '.hero{}',
          html: '<section class="hero">Published</section>',
          projectData: { pages: [{ id: 'published' }] },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    await app.request('/api/projects/product/205/draft?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '.product{}',
          html: '<section class="product">Draft</section>',
          projectData: { pages: [{ id: 'draft-product' }] },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });

    const response = await app.request('/api/targets?channelId=1');
    const targets = await response.json() as Array<{ kind: string; ref: string; status: string }>;

    expect(response.status).toBe(200);
    expect(targets.find((target) => target.kind === 'content_page' && target.ref === '101')?.status).toBe('published');
    expect(targets.find((target) => target.kind === 'product' && target.ref === '205')?.status).toBe('draft');
    expect(targets.find((target) => target.kind === 'category' && target.ref === '12')?.status).toBe('unmanaged');
  });

  it('deletes drafts so reload can fall back to the published project', async () => {
    const app = createRouteTestApp();
    await app.request('/api/projects/content_page/101/draft?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '.hero{}',
          html: '<section class="hero">Draft</section>',
          projectData: { pages: [{ id: 'draft' }] },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });

    const deleteResponse = await app.request('/api/projects/content_page/101/draft?channelId=1', {
      headers: jsonHeaders(),
      method: 'DELETE',
    });
    const loadResponse = await app.request('/api/projects/content_page/101?channelId=1');
    const loaded = await loadResponse.json() as { draft: unknown };

    expect(deleteResponse.status).toBe(200);
    expect(loaded.draft).toBeNull();
  });

  it('saves and lists custom blocks for the current store', async () => {
    const app = createRouteTestApp();
    const saveResponse = await app.request('/api/custom-blocks', {
      body: JSON.stringify({
        name: 'Hero',
        payload: {
          css: '.hero{}',
          html: '<section class="hero">Hero</section>',
          projectData: { type: 'section' },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const listResponse = await app.request('/api/custom-blocks');
    const blocks = await listResponse.json() as Array<{ id: string; name: string; r2Key: string }>;
    const detailResponse = await app.request(`/api/custom-blocks/${blocks[0]?.id}`);
    const detail = await detailResponse.json() as { payload: { html: string } };
    const deleteResponse = await app.request(`/api/custom-blocks/${blocks[0]?.id}`, {
      headers: jsonHeaders(),
      method: 'DELETE',
    });
    const listAfterDeleteResponse = await app.request('/api/custom-blocks');
    const blocksAfterDelete = await listAfterDeleteResponse.json() as Array<{ id: string }>;

    expect(saveResponse.status).toBe(200);
    expect(blocks[0]?.name).toBe('Hero');
    expect(blocks[0]?.r2Key).toContain('/custom-blocks/block_');
    expect(detail.payload.html).toBe('<section class="hero">Hero</section>');
    expect(deleteResponse.status).toBe(200);
    expect(blocksAfterDelete.some((block) => block.id === blocks[0]?.id)).toBe(false);
  });

  it('creates validated media upload intents', async () => {
    const app = createRouteTestApp();
    const response = await app.request('/api/media/presign', {
      body: JSON.stringify({
        contentType: 'image/png',
        filename: 'Hero Image.png',
        size: 2048,
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const intent = await response.json() as { headers: Record<string, string>; id: string; key: string; method: string; uploadUrl: string };

    expect(response.status).toBe(200);
    expect(intent.key).toContain('/media/');
    expect(intent.key).toContain('-Hero-Image.png');
    expect(intent.method).toBe('PUT');
    expect(intent.headers).toEqual({ 'content-type': 'image/png' });
    expect(intent.uploadUrl).toContain('/api/media/dev-upload/');
    const listResponse = await app.request('/api/media');
    const assets = await listResponse.json() as Array<{ filename: string; id: string; key: string }>;

    expect(assets).toMatchObject([{ filename: 'Hero-Image.png', id: intent.id }]);
  });

  it('deletes media metadata', async () => {
    const app = createRouteTestApp();
    const createResponse = await app.request('/api/media/presign', {
      body: JSON.stringify({
        contentType: 'image/png',
        filename: 'Hero Image.png',
        size: 2048,
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const intent = await createResponse.json() as { id: string };
    const deleteResponse = await app.request(`/api/media/${intent.id}`, {
      headers: jsonHeaders(),
      method: 'DELETE',
    });
    const listResponse = await app.request('/api/media');
    const assets = await listResponse.json() as unknown[];

    expect(deleteResponse.status).toBe(200);
    expect(assets).toEqual([]);
  });

  it('marks media uploads as ready for editor insertion', async () => {
    const app = createRouteTestApp();
    const createResponse = await app.request('/api/media/presign', {
      body: JSON.stringify({
        contentType: 'image/webp',
        filename: 'Hero.webp',
        size: 2048,
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const intent = await createResponse.json() as { id: string };
    const uploadResponse = await app.request(`/api/media/dev-upload/${encodeURIComponent(`stores/${process.env.CANVAS_V2_DEV_STORE_HASH}/media/test.webp`)}`, {
      body: new Uint8Array([1, 2, 3]),
      headers: {
        ...jsonHeaders(),
        'content-type': 'image/webp',
      },
      method: 'PUT',
    });
    const completeResponse = await app.request(`/api/media/${intent.id}/complete`, {
      headers: jsonHeaders(),
      method: 'POST',
    });
    const completed = await completeResponse.json() as { publicUrl: string | null; status: string };

    expect(uploadResponse.status).toBe(200);
    expect(completeResponse.status).toBe(200);
    expect(completed.status).toBe('ready');
    expect(completed.publicUrl).toContain('/api/media/dev-object/');
  });

  it('serves dev-uploaded media bytes from the completed object URL', async () => {
    const app = createRouteTestApp();
    const createResponse = await app.request('/api/media/presign', {
      body: JSON.stringify({
        contentType: 'image/png',
        filename: 'Hero.png',
        size: 3,
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const intent = await createResponse.json() as { asset: { id: string }; headers: Record<string, string>; uploadUrl: string };
    const uploadResponse = await app.request(intent.uploadUrl, {
      body: new Uint8Array([1, 2, 3]),
      headers: {
        ...jsonHeaders(),
        ...intent.headers,
      },
      method: 'PUT',
    });
    const completeResponse = await app.request(`/api/media/${intent.asset.id}/complete`, {
      headers: jsonHeaders(),
      method: 'POST',
    });
    const completed = await completeResponse.json() as { publicUrl: string };
    const objectResponse = await app.request(completed.publicUrl);

    expect(uploadResponse.status).toBe(200);
    expect(objectResponse.status).toBe(200);
    expect(objectResponse.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await objectResponse.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('rejects invalid media upload intents', async () => {
    const app = createRouteTestApp();
    const response = await app.request('/api/media/presign', {
      body: JSON.stringify({
        contentType: 'text/html',
        filename: 'bad.html',
        size: 2048,
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ message: 'Unsupported media content type.' });
  });

  it('blocks media upload intents when the plan media quota is exhausted', async () => {
    const app = createRouteTestApp();
    process.env.CANVAS_V2_DEV_PLAN_TIER = 'free';
    const response = await app.request('/api/media/presign', {
      body: JSON.stringify({
        contentType: 'image/png',
        filename: 'blocked.png',
        size: 1,
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      currentBytes: 0,
      limitBytes: 0,
      message: 'Plan media quota reached.',
    });
  });

  it('publishes projects with revision metadata', async () => {
    const app = createRouteTestApp();
    const publishResponse = await app.request('/api/projects/product/205/publish?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '.product{}',
          html: '<section class="product">Published</section>',
          projectData: { pages: [{ id: 'published' }] },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const published = await publishResponse.json() as { quality: { score: number }; revision: number; r2Key: string; scopeMode: string; targetWrite: { fieldName: string; targetKind: string } };

    expect(publishResponse.status).toBe(200);
    expect(published.revision).toBe(1);
    expect(published.quality.score).toBe(100);
    expect(published.scopeMode).toBe('storewide');
    expect(published.r2Key).toContain('/projects/channel_1/product/205/rev_1.json');
    expect(published.targetWrite).toMatchObject({ fieldName: 'description', targetKind: 'product' });
  });

  it('rejects unsafe publish output before target writes', async () => {
    const app = createRouteTestApp();
    const response = await app.request('/api/projects/content_page/101/publish?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '',
          html: '<script>alert(1)</script>',
          projectData: {},
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ message: 'Inline scripts are not allowed.' });
  });

  it('blocks publishes when the managed BigCommerce field changed externally', async () => {
    const app = createRouteTestApp();
    const storeHash = process.env.CANVAS_V2_DEV_STORE_HASH ?? 'devstore';
    const first = await app.request('/api/projects/content_page/101/publish?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '.page{}',
          html: '<section class="page">One</section>',
          projectData: { pages: [{ id: 'one' }] },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    await getCanvasTargetAdapter().writeTarget({
      channelId: 1,
      fieldName: 'body',
      markerHtml: buildCanvasMarker({
        projectId: 'external',
        revision: 99,
        targetKind: 'content_page',
      }, '<section class="page">External</section>'),
      storeHash,
      targetKind: 'content_page',
      targetRef: '101',
    });

    const second = await app.request('/api/projects/content_page/101/publish?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '.page{}',
          html: '<section class="page">Two</section>',
          projectData: { pages: [{ id: 'two' }] },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const body = await second.json() as { conflict: { status: string }; message: string };

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(body).toMatchObject({
      conflict: { status: 'conflict' },
      message: 'The BigCommerce target changed since the last Canvas publish. Reload before publishing.',
    });
  });

  it('lists published revision history for a target', async () => {
    const app = createRouteTestApp();
    for (const label of ['One', 'Two']) {
      await app.request('/api/projects/content_page/101/publish?channelId=1', {
        body: JSON.stringify({
          compiled: {
            css: '.page{}',
            html: `<section class="page">${label}</section>`,
            projectData: { pages: [{ id: label.toLowerCase() }] },
          },
        }),
        headers: jsonHeaders(),
        method: 'POST',
      });
    }

    const response = await app.request('/api/projects/content_page/101/revisions?channelId=1');
    const revisions = await response.json() as Array<{ revision: number; r2Key: string }>;

    expect(revisions).toMatchObject([{ revision: 2 }, { revision: 1 }]);
    expect(revisions[0]?.r2Key).toContain('/rev_2.json');
  });

  it('loads and restores an immutable revision as the current draft', async () => {
    const app = createRouteTestApp();
    for (const label of ['One', 'Two']) {
      await app.request('/api/projects/content_page/101/publish?channelId=1', {
        body: JSON.stringify({
          compiled: {
            css: '.page{}',
            html: `<section class="page">${label}</section>`,
            projectData: { pages: [{ id: label.toLowerCase() }] },
          },
        }),
        headers: jsonHeaders(),
        method: 'POST',
      });
    }

    const revisionResponse = await app.request('/api/projects/content_page/101/revisions/1?channelId=1');
    const revision = await revisionResponse.json() as { compiled: { projectData: Record<string, unknown> }; revision: number };
    const restoreResponse = await app.request('/api/projects/content_page/101/revisions/1/restore?channelId=1', {
      headers: jsonHeaders(),
      method: 'POST',
    });
    const restored = await restoreResponse.json() as { draft: { projectData: Record<string, unknown> }; revision: number };
    const loadResponse = await app.request('/api/projects/content_page/101?channelId=1');
    const loaded = await loadResponse.json() as { draft: { projectData: Record<string, unknown> } | null };

    expect(revision.revision).toBe(1);
    expect(revision.compiled.projectData).toEqual({ pages: [{ id: 'one' }] });
    expect(restored).toMatchObject({
      draft: { projectData: { pages: [{ id: 'one' }] } },
      revision: 1,
    });
    expect(loaded.draft?.projectData).toEqual({ pages: [{ id: 'one' }] });
  });

  it('blocks new targets when the current plan quota is exhausted', async () => {
    const app = createRouteTestApp();
    process.env.CANVAS_V2_DEV_PLAN_TIER = 'free';

    const first = await app.request('/api/projects/content_page/101/publish?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '.page{}',
          html: '<section class="page">One</section>',
          projectData: { pages: [{ id: 'one' }] },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });
    const second = await app.request('/api/projects/content_page/102/publish?channelId=1', {
      body: JSON.stringify({
        compiled: {
          css: '.page{}',
          html: '<section class="page">Two</section>',
          projectData: { pages: [{ id: 'two' }] },
        },
      }),
      headers: jsonHeaders(),
      method: 'POST',
    });

    expect(first.status).toBe(200);
    expect(second.status).toBe(403);
    await expect(second.json()).resolves.toMatchObject({
      message: 'Plan quota reached for this target type.',
      quota: { allowed: false, currentCount: 1, limit: 1 },
    });
  });
});
