import { afterEach, describe, expect, it } from 'vitest';
import { BigCommerceApiError, BigCommerceApiTargetClient, BigCommerceBlogPostAdapter, BigCommerceBrandBindingAdapter, BigCommerceCategoryAdapter, BigCommerceCompositeTargetAdapter, BigCommerceContentPageAdapter, BigCommerceProductAdapter, BigCommerceWidgetAdapter, FixtureCanvasTargetAdapter, getCanvasTargetAdapter, type BigCommerceRequestInput, type BigCommerceTargetClient } from '../target-adapters';

class RecordingTargetClient implements BigCommerceTargetClient {
  readonly requests: Array<{ input: BigCommerceRequestInput; storeHash: string }> = [];

  async request<T>(storeHash: string, input: BigCommerceRequestInput): Promise<T> {
    this.requests.push({ input, storeHash });
    return {} as T;
  }
}

describe('Canvas V2 target adapters', () => {
  const originalTargetAdapter = process.env.CANVAS_V2_TARGET_ADAPTER;

  afterEach(() => {
    if (originalTargetAdapter === undefined) {
      delete process.env.CANVAS_V2_TARGET_ADAPTER;
    } else {
      process.env.CANVAS_V2_TARGET_ADAPTER = originalTargetAdapter;
    }
  });

  it('lists fixture targets by channel and records target writes', async () => {
    const adapter = new FixtureCanvasTargetAdapter();
    const targets = await adapter.listTargets('devstore', 1);
    const result = await adapter.writeTarget({
      channelId: 1,
      fieldName: 'description',
      markerHtml: '<!-- canvas -->',
      storeHash: 'devstore',
      targetKind: 'product',
      targetRef: '205',
    });

    expect(targets.some((target) => target.kind === 'product' && target.ref === '205')).toBe(true);
    expect(result).toMatchObject({
      fieldName: 'description',
      previewUrl: '/sample-product/',
      scopeMode: 'storewide',
      targetKind: 'product',
      targetRef: '205',
    });
  });

  it('lists fixture binding options without turning brands into publish targets', async () => {
    const adapter = new FixtureCanvasTargetAdapter();
    const targets = await adapter.listTargets('devstore', 1);
    const bindings = await adapter.listBindingOptions('devstore', 1);

    expect(targets.some((target) => String(target.kind) === 'brand')).toBe(false);
    expect(bindings).toEqual(expect.arrayContaining([
      { kind: 'product', label: 'Sample Product', ref: '205', url: '/sample-product/' },
      { kind: 'brand', label: 'Fixture Brand', ref: '33', url: '/brands/fixture-brand/' },
    ]));
  });

  it('returns deterministic fixture widget mappings for widget writes', async () => {
    const adapter = new FixtureCanvasTargetAdapter();
    const first = await adapter.writeTarget({
      channelId: 1,
      fieldName: 'template/configuration/placement',
      markerHtml: '<section>Widget</section>',
      storeHash: 'devstore',
      targetKind: 'widget',
      targetRef: 'home-hero',
    });
    const second = await adapter.writeTarget({
      channelId: 1,
      fieldName: 'template/configuration/placement',
      markerHtml: '<section>Widget Updated</section>',
      storeHash: 'devstore',
      targetKind: 'widget',
      targetRef: 'home-hero',
      widgetMapping: first.widgetMapping,
    });

    expect(first.widgetMapping).toEqual({
      configurationUuid: 'fixture_widget_home-hero',
      placementUuid: 'fixture_placement_home-hero',
      templateUuid: 'fixture_template_home-hero',
    });
    expect(second.widgetMapping).toEqual(first.widgetMapping);
  });

  it('builds BigCommerce product update requests', async () => {
    const client = new RecordingTargetClient();
    const adapter = new BigCommerceProductAdapter(client);

    await adapter.writeTarget({
      channelId: 1,
      fieldName: 'description',
      markerHtml: '<section>Product</section>',
      storeHash: 'devstore',
      targetKind: 'product',
      targetRef: '205',
    });

    expect(client.requests[0]).toEqual({
      input: {
        body: { description: '<section>Product</section>' },
        method: 'PUT',
        path: '/v3/catalog/products/205',
      },
      storeHash: 'devstore',
    });
  });

  it('reads BigCommerce product field snapshots for conflict checks', async () => {
    const client = new RecordingTargetClient();
    client.request = async <T>(storeHash: string, input: BigCommerceRequestInput): Promise<T> => {
      client.requests.push({ input, storeHash });
      return { data: { custom_url: { url: '/p/' }, description: '<p>Live</p>', id: 205, name: 'Product' } } as T;
    };
    const adapter = new BigCommerceProductAdapter(client);

    const snapshot = await adapter.readTargetField({
      channelId: 1,
      storeHash: 'devstore',
      targetKind: 'product',
      targetRef: '205',
    });

    expect(snapshot).toEqual({
      fieldBody: '<p>Live</p>',
      previewUrl: '/p/',
      targetKind: 'product',
      targetRef: '205',
    });
    expect(client.requests[0]?.input.path).toBe('/v3/catalog/products/205');
  });

  it('reads fixture target fields after writes', async () => {
    const adapter = new FixtureCanvasTargetAdapter();
    await adapter.writeTarget({
      channelId: 1,
      fieldName: 'body',
      markerHtml: '<section>Stored</section>',
      storeHash: 'devstore',
      targetKind: 'content_page',
      targetRef: '101',
    });

    await expect(adapter.readTargetField({
      channelId: 1,
      storeHash: 'devstore',
      targetKind: 'content_page',
      targetRef: '101',
    })).resolves.toMatchObject({
      fieldBody: '<section>Stored</section>',
      previewUrl: '/about-us/',
    });
  });

  it('builds target-specific BigCommerce write paths', async () => {
    const cases = [
      { adapter: BigCommerceContentPageAdapter, kind: 'content_page' as const, path: '/v3/content/pages/101', ref: '101' },
      { adapter: BigCommerceCategoryAdapter, kind: 'category' as const, path: '/v3/catalog/categories/12', ref: '12' },
      { adapter: BigCommerceBlogPostAdapter, kind: 'blog_post' as const, path: '/v2/blog/posts/7', ref: '7' },
      { adapter: BigCommerceWidgetAdapter, kind: 'widget' as const, path: '/v3/content/widget-templates', ref: 'home-hero' },
    ];

    for (const item of cases) {
      const client = new RecordingTargetClient();
      const Adapter = item.adapter;
      const adapter = new Adapter(client);
      await adapter.writeTarget({
        channelId: 1,
        fieldName: 'body',
        markerHtml: '<section>Canvas</section>',
        storeHash: 'devstore',
        targetKind: item.kind,
        targetRef: item.ref,
      });

      expect(client.requests[0]?.input.path).toBe(item.path);
    }
  });

  it('creates widget template, widget, and placement records when writing widgets', async () => {
    const client = new RecordingTargetClient();
    client.request = async <T>(storeHash: string, input: BigCommerceRequestInput): Promise<T> => {
      client.requests.push({ input, storeHash });
      if (input.path === '/v3/content/widget-templates') return { data: { uuid: 'template_1' } } as T;
      if (input.path === '/v3/content/widgets') return { data: { uuid: 'widget_1' } } as T;
      return {} as T;
    };
    const adapter = new BigCommerceWidgetAdapter(client);

    await adapter.writeTarget({
      channelId: 2,
      fieldName: 'template/configuration/placement',
      markerHtml: '<section>Widget</section>',
      storeHash: 'devstore',
      targetKind: 'widget',
      targetRef: 'home-hero',
    });

    expect(client.requests.map((request) => request.input.path)).toEqual([
      '/v3/content/widget-templates',
      '/v3/content/widgets',
      '/v3/content/placements',
    ]);
    expect(client.requests[2]?.input.body).toMatchObject({
      channel_id: 2,
      region: 'canvas_v2',
      status: 'active',
      widget_uuid: 'widget_1',
    });
  });

  it('updates existing widget templates and placements when a mapping is available', async () => {
    const client = new RecordingTargetClient();
    const adapter = new BigCommerceWidgetAdapter(client);

    const result = await adapter.writeTarget({
      channelId: 2,
      fieldName: 'template/configuration/placement',
      markerHtml: '<section>Updated Widget</section>',
      storeHash: 'devstore',
      targetKind: 'widget',
      targetRef: 'home-hero',
      widgetMapping: {
        configurationUuid: 'widget_1',
        placementUuid: 'placement_1',
        templateUuid: 'template_1',
      },
    });

    expect(client.requests.map((request) => request.input)).toEqual([
      {
        body: {
          channel_id: 2,
          create_new_version: true,
          html: '<section>Updated Widget</section>',
          name: 'Canvas V2 home-hero',
        },
        method: 'PUT',
        path: '/v3/content/widget-templates/template_1',
      },
      {
        body: {
          channel_id: 2,
          entity_id: 'home-hero',
          region: 'canvas_v2',
          status: 'active',
          widget_uuid: 'widget_1',
        },
        method: 'PUT',
        path: '/v3/content/placements/placement_1',
      },
    ]);
    expect(result.widgetMapping).toEqual({
      configurationUuid: 'widget_1',
      placementUuid: 'placement_1',
      templateUuid: 'template_1',
    });
  });

  it('recreates widget resources when the saved template UUID is stale', async () => {
    const client = new RecordingTargetClient();
    client.request = async <T>(storeHash: string, input: BigCommerceRequestInput): Promise<T> => {
      client.requests.push({ input, storeHash });
      if (input.method === 'PUT' && input.path === '/v3/content/widget-templates/template_old') {
        throw new BigCommerceApiError('missing template', 404, '');
      }
      if (input.path === '/v3/content/widget-templates') return { data: { uuid: 'template_new' } } as T;
      if (input.path === '/v3/content/widgets') return { data: { uuid: 'widget_new' } } as T;
      if (input.path === '/v3/content/placements') return { data: { uuid: 'placement_new' } } as T;
      return {} as T;
    };
    const adapter = new BigCommerceWidgetAdapter(client);

    const result = await adapter.writeTarget({
      channelId: 2,
      fieldName: 'template/configuration/placement',
      markerHtml: '<section>Widget</section>',
      storeHash: 'devstore',
      targetKind: 'widget',
      targetRef: 'home-hero',
      widgetMapping: {
        configurationUuid: 'widget_old',
        placementUuid: 'placement_old',
        templateUuid: 'template_old',
      },
    });

    expect(client.requests.map((request) => `${request.input.method} ${request.input.path}`)).toEqual([
      'PUT /v3/content/widget-templates/template_old',
      'POST /v3/content/widget-templates',
      'POST /v3/content/widgets',
      'POST /v3/content/placements',
    ]);
    expect(result.widgetMapping).toEqual({
      configurationUuid: 'widget_new',
      placementUuid: 'placement_new',
      templateUuid: 'template_new',
    });
  });

  it('recreates widget placements when only the saved placement UUID is stale', async () => {
    const client = new RecordingTargetClient();
    client.request = async <T>(storeHash: string, input: BigCommerceRequestInput): Promise<T> => {
      client.requests.push({ input, storeHash });
      if (input.method === 'PUT' && input.path === '/v3/content/placements/placement_old') {
        throw new BigCommerceApiError('missing placement', 404, '');
      }
      if (input.method === 'POST' && input.path === '/v3/content/placements') {
        return { data: { uuid: 'placement_new' } } as T;
      }
      return {} as T;
    };
    const adapter = new BigCommerceWidgetAdapter(client);

    const result = await adapter.writeTarget({
      channelId: 2,
      fieldName: 'template/configuration/placement',
      markerHtml: '<section>Widget</section>',
      storeHash: 'devstore',
      targetKind: 'widget',
      targetRef: 'home-hero',
      widgetMapping: {
        configurationUuid: 'widget_existing',
        placementUuid: 'placement_old',
        templateUuid: 'template_existing',
      },
    });

    expect(client.requests.map((request) => `${request.input.method} ${request.input.path}`)).toEqual([
      'PUT /v3/content/widget-templates/template_existing',
      'PUT /v3/content/placements/placement_old',
      'POST /v3/content/placements',
    ]);
    expect(result.widgetMapping).toEqual({
      configurationUuid: 'widget_existing',
      placementUuid: 'placement_new',
      templateUuid: 'template_existing',
    });
  });

  it('builds authenticated BigCommerce API requests', async () => {
    const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://api.bigcommerce.com/stores/devstore/v3/catalog/products?limit=250');
      expect(init?.headers).toMatchObject({
        'content-type': 'application/json',
        'x-auth-token': 'token_123',
      });
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    };
    const client = new BigCommerceApiTargetClient(async () => 'token_123', fetcher as typeof fetch);

    await expect(client.request('devstore', { method: 'GET', path: '/v3/catalog/products?limit=250' })).resolves.toEqual({ data: [] });
  });

  it('exposes BigCommerce API error status codes', async () => {
    const client = new BigCommerceApiTargetClient(async () => 'token_123', (async () => new Response('missing', { status: 404 })) as typeof fetch);

    await expect(client.request('devstore', { method: 'GET', path: '/v3/missing' })).rejects.toMatchObject({
      body: 'missing',
      status: 404,
    });
  });

  it('rejects BigCommerce API requests without server-side tokens', async () => {
    const client = new BigCommerceApiTargetClient(async () => null);

    await expect(client.request('devstore', { method: 'GET', path: '/v3/catalog/products' }))
      .rejects.toThrow('Missing BigCommerce access token.');
  });

  it('handles empty BigCommerce API responses', async () => {
    const client = new BigCommerceApiTargetClient(
      async () => 'token_123',
      (async () => new Response(null, { status: 204 })) as typeof fetch,
    );

    await expect(client.request('devstore', { method: 'PUT', path: '/v3/no-content' })).resolves.toBeUndefined();
  });

  it('discovers targets through BigCommerce adapters', async () => {
    const client = new RecordingTargetClient();
    client.request = async <T>(_storeHash: string, input: BigCommerceRequestInput): Promise<T> => {
      if (input.path.startsWith('/v3/content/pages')) return { data: [{ body: '<p>x</p>', id: 101, name: 'About', url: '/about/' }] } as T;
      if (input.path.startsWith('/v3/catalog/products')) return { data: [{ custom_url: { url: '/p/' }, description: '<!-- ap-canvas:start -->', id: 205, name: 'Product' }] } as T;
      if (input.path.startsWith('/v3/catalog/categories')) return { data: [{ custom_url: { url: '/c/' }, description: '<!-- ap-canvas:start -->', id: 12, name: 'Category' }] } as T;
      if (input.path.startsWith('/v2/blog/posts')) return [{ body: '<!-- ap-canvas:start -->', id: 7, title: 'Post', url: '/blog/post/' }] as T;
      if (input.path.startsWith('/v3/content/widget-templates')) return { data: [{ name: 'Widget', uuid: 'w_1' }] } as T;
      return {} as T;
    };
    const adapter = new BigCommerceCompositeTargetAdapter(client);

    const targets = await adapter.listTargets('devstore', 1);

    expect(targets.map((target) => target.kind)).toEqual(['blog_post', 'category', 'content_page', 'product', 'widget']);
    expect(targets.find((target) => target.kind === 'content_page')).toMatchObject({ name: 'About', previewUrl: '/about/' });
    expect(targets.filter((target) => ['blog_post', 'category', 'product'].includes(target.kind)).every((target) => target.status === 'published')).toBe(true);
  });

  it('discovers BigCommerce brand binding options separately from targets', async () => {
    const client = new RecordingTargetClient();
    client.request = async <T>(_storeHash: string, input: BigCommerceRequestInput): Promise<T> => {
      client.requests.push({ input, storeHash: _storeHash });
      return { data: [{ id: 33, name: 'Acme' }] } as T;
    };
    const adapter = new BigCommerceBrandBindingAdapter(client);

    await expect(adapter.listBindingOptions('devstore')).resolves.toEqual([
      { kind: 'brand', label: 'Acme', ref: '33' },
    ]);
    expect(client.requests[0]?.input.path).toBe('/v3/catalog/brands?limit=250&page=1');
  });

  it('combines target and brand binding options through the composite adapter', async () => {
    const client = new RecordingTargetClient();
    client.request = async <T>(_storeHash: string, input: BigCommerceRequestInput): Promise<T> => {
      if (input.path.startsWith('/v3/content/pages')) return { data: [] } as T;
      if (input.path.startsWith('/v3/catalog/products')) return { data: [{ id: 205, name: 'Product' }] } as T;
      if (input.path.startsWith('/v3/catalog/categories')) return { data: [{ id: 12, name: 'Category' }] } as T;
      if (input.path.startsWith('/v2/blog/posts')) return [{ id: 7, title: 'Post' }] as T;
      if (input.path.startsWith('/v3/content/widget-templates')) return { data: [] } as T;
      if (input.path.startsWith('/v3/catalog/brands')) return { data: [{ id: 33, name: 'Brand' }] } as T;
      return {} as T;
    };
    const adapter = new BigCommerceCompositeTargetAdapter(client);

    await expect(adapter.listBindingOptions('devstore', 1)).resolves.toEqual([
      { kind: 'blog_post', label: 'Post', ref: '7' },
      { kind: 'category', label: 'Category', ref: '12' },
      { kind: 'product', label: 'Product', ref: '205' },
      { kind: 'brand', label: 'Brand', ref: '33' },
    ]);
  });

  it('keeps target discovery usable when one BigCommerce target group is unavailable', async () => {
    const client = new RecordingTargetClient();
    client.request = async <T>(_storeHash: string, input: BigCommerceRequestInput): Promise<T> => {
      if (input.path.startsWith('/v3/content/pages')) return { data: [{ id: 101, name: 'About', url: '/about/' }] } as T;
      if (input.path.startsWith('/v3/catalog/products')) return { data: [{ id: 205, name: 'Product' }] } as T;
      if (input.path.startsWith('/v3/catalog/categories')) return { data: [] } as T;
      if (input.path.startsWith('/v2/blog/posts')) return [] as T;
      if (input.path.startsWith('/v3/content/widget-templates')) throw new BigCommerceApiError('widget templates unavailable', 404, '');
      return {} as T;
    };
    const adapter = new BigCommerceCompositeTargetAdapter(client);

    const targets = await adapter.listTargets('devstore', 1);

    expect(targets.map((target) => target.kind)).toEqual(['content_page', 'product']);
  });

  it('follows BigCommerce v3 pagination for large target lists', async () => {
    const client = new RecordingTargetClient();
    client.request = async <T>(_storeHash: string, input: BigCommerceRequestInput): Promise<T> => {
      client.requests.push({ input, storeHash: _storeHash });
      if (input.path.endsWith('page=1')) {
        return { data: [{ id: 1, name: 'Product 1' }], meta: { pagination: { total_pages: 2 } } } as T;
      }
      if (input.path.endsWith('page=2')) {
        return { data: [{ id: 2, name: 'Product 2' }], meta: { pagination: { total_pages: 2 } } } as T;
      }
      return { data: [] } as T;
    };
    const adapter = new BigCommerceProductAdapter(client);

    const targets = await adapter.listTargets('devstore', 1);

    expect(targets.map((target) => target.name)).toEqual(['Product 1', 'Product 2']);
    expect(client.requests.map((request) => request.input.path)).toEqual([
      '/v3/catalog/products?limit=250&page=1',
      '/v3/catalog/products?limit=250&page=2',
    ]);
  });

  it('dispatches writes through the composite adapter by target kind', async () => {
    const client = new RecordingTargetClient();
    const adapter = new BigCommerceCompositeTargetAdapter(client);

    await adapter.writeTarget({
      channelId: 1,
      fieldName: 'description',
      markerHtml: '<section>Canvas</section>',
      storeHash: 'devstore',
      targetKind: 'category',
      targetRef: '12',
    });

    expect(client.requests[0]?.input).toMatchObject({
      body: { description: '<section>Canvas</section>' },
      method: 'PUT',
      path: '/v3/catalog/categories/12',
    });
  });

  it('does not fall back to fixture targets when live mode lacks a store token', () => {
    process.env.CANVAS_V2_TARGET_ADAPTER = 'bigcommerce';

    expect(() => getCanvasTargetAdapter(null)).toThrow('BigCommerce live mode requires an authenticated store token.');
  });

  it('URL-encodes target refs in BigCommerce write paths', async () => {
    const client = new RecordingTargetClient();
    const adapter = new BigCommerceContentPageAdapter(client);

    await adapter.writeTarget({
      channelId: 1,
      fieldName: 'body',
      markerHtml: '<section>Encoded</section>',
      storeHash: 'devstore',
      targetKind: 'content_page',
      targetRef: 'folder/page 101',
    });

    expect(client.requests[0]?.input.path).toBe('/v3/content/pages/folder%2Fpage%20101');
  });
});
