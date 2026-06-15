/**
 * @module target-adapters
 * BigCommerce target adapter boundary for Canvas V2. The fixture adapter keeps
 * local development deterministic while matching the shape expected from the
 * future Content, Catalog, Blog, and Widget API implementations.
 */
import { TARGET_PUBLISH_DESCRIPTORS, type CanvasTargetKind, type CanvasTargetSummary } from './targets';
import { CanvasRuntimeError, isBigCommerceRuntimeMode } from './runtime-mode';
import type { CanvasBindingOption } from '@arcane/canvas-editor';

export interface TargetWriteInput {
  channelId: number;
  fieldName: string;
  markerHtml: string;
  storeHash: string;
  targetKind: CanvasTargetKind;
  targetRef: string;
  widgetMapping?: {
    configurationUuid?: string | null;
    placementUuid?: string | null;
    templateUuid?: string | null;
  } | null;
}

export interface TargetReadInput {
  channelId: number;
  storeHash: string;
  targetKind: CanvasTargetKind;
  targetRef: string;
}

export interface TargetFieldSnapshot {
  fieldBody: string;
  previewUrl: string | null;
  targetKind: CanvasTargetKind;
  targetRef: string;
}

export interface TargetMetadataSnapshot {
  editableFields: Array<keyof TargetMetadataUpdate>;
  metaDescription: string;
  metaTitle: string;
  pageTitle: string;
  path: string;
  searchVisible: boolean;
  visible: boolean;
}

export interface TargetMetadataUpdate {
  metaDescription?: string;
  metaTitle?: string;
  pageTitle?: string;
  path?: string;
  searchVisible?: boolean;
  visible?: boolean;
}

export interface TargetWriteResult {
  fieldName: string;
  previewUrl: string | null;
  scopeMode: 'channel' | 'storewide';
  targetKind: CanvasTargetKind;
  targetRef: string;
  updatedAt: string;
  widgetMapping?: {
    configurationUuid?: string | null;
    placementUuid?: string | null;
    templateUuid?: string | null;
  };
}

export interface CanvasTargetAdapter {
  listBindingOptions(storeHash: string, channelId: number): Promise<CanvasBindingOption[]>;
  listTargets(storeHash: string, channelId: number): Promise<CanvasTargetSummary[]>;
  readTargetField(input: TargetReadInput): Promise<TargetFieldSnapshot>;
  readTargetMetadata(input: TargetReadInput): Promise<TargetMetadataSnapshot>;
  writeTargetMetadata(input: TargetReadInput, metadata: TargetMetadataUpdate): Promise<TargetMetadataSnapshot>;
  writeTarget(input: TargetWriteInput): Promise<TargetWriteResult>;
}

export interface BigCommerceRequestInput {
  body?: unknown;
  method: 'GET' | 'POST' | 'PUT';
  path: string;
}

export interface BigCommerceTargetClient {
  request<T>(storeHash: string, input: BigCommerceRequestInput): Promise<T>;
}

export type BigCommerceAccessTokenProvider = (storeHash: string) => Promise<string | null>;

type BigCommerceListResponse<T> = T[] | { data?: T[] };
type BindingTargetKind = Extract<CanvasTargetKind, CanvasBindingOption['kind']>;

interface BigCommerceContentPage {
  body?: string;
  channel_id?: number;
  id: number;
  is_visible?: boolean;
  meta_description?: string;
  meta_title?: string;
  name?: string;
  title?: string;
  type?: string;
  url?: string;
}

interface BigCommerceCatalogEntity {
  custom_url?: { url?: string };
  description?: string;
  id: number;
  is_visible?: boolean;
  meta_description?: string;
  name: string;
  page_title?: string;
}

interface BigCommerceBrand {
  custom_url?: { url?: string };
  id: number;
  name: string;
}

interface BigCommerceBlogPost {
  body?: string;
  id: number;
  is_published?: boolean;
  meta_description?: string;
  preview_url?: string;
  title: string;
  url?: string;
}

interface BigCommerceWidgetTemplate {
  name?: string;
  uuid: string;
}

interface BigCommercePagination {
  current_page?: number;
  total_pages?: number;
}

interface BigCommercePaginatedResponse<T> {
  data?: T[];
  meta?: { pagination?: BigCommercePagination };
}

const fixtureTargets: CanvasTargetSummary[] = [
  { channelId: 1, kind: 'content_page', ref: '101', name: 'About Us', previewUrl: '/about-us/', scopeMode: 'channel', status: 'unmanaged' },
  { channelId: 1, kind: 'product', ref: '205', name: 'Sample Product', previewUrl: '/sample-product/', scopeMode: 'storewide', status: 'unmanaged' },
  { channelId: 1, kind: 'category', ref: '12', name: 'Featured Category', previewUrl: '/featured/', scopeMode: 'storewide', status: 'unmanaged' },
  { channelId: 1, kind: 'blog_post', ref: '7', name: 'Launch Post', previewUrl: '/blog/launch-post/', scopeMode: 'storewide', status: 'unmanaged' },
  { channelId: 1, kind: 'widget', ref: 'home-hero', name: 'Home Hero Widget', previewUrl: '/', scopeMode: 'channel', status: 'unmanaged' },
];

const fixtureBrandBindings: CanvasBindingOption[] = [
  { kind: 'brand', label: 'Fixture Brand', ref: '33', url: '/brands/fixture-brand/' },
];

const fixtureWrites = new Map<string, TargetWriteResult & { markerHtml: string }>();
const fixtureMetadata = new Map<string, TargetMetadataSnapshot>();
let fixtureAdapter: FixtureCanvasTargetAdapter | null = null;

/** Error type used when BigCommerce returns a non-2xx API response. */
export class BigCommerceApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(message);
    this.name = 'BigCommerceApiError';
  }
}

/** Extracts v2 array responses and v3 `{ data }` responses into one shape. */
function unwrapList<T>(response: BigCommerceListResponse<T>): T[] {
  return Array.isArray(response) ? response : response.data ?? [];
}

/** Rewrites or appends one query param without depending on URL base parsing. */
function withQueryParam(path: string, key: string, value: string): string {
  const [pathname, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.set(key, value);
  const serialized = params.toString();
  return serialized ? `${pathname}?${serialized}` : pathname;
}

/** Builds the fixture key used by tests and the local scaffold adapter. */
function fixtureWriteKey(input: Pick<TargetWriteInput, 'channelId' | 'storeHash' | 'targetKind' | 'targetRef'>): string {
  return `${input.storeHash}:${input.channelId}:${input.targetKind}:${input.targetRef}`;
}

/** Returns stable default metadata for fixture targets that have not been edited. */
function fixtureDefaultMetadata(target: CanvasTargetSummary | undefined, input: TargetReadInput): TargetMetadataSnapshot {
  return {
    editableFields: ['pageTitle', 'metaTitle', 'metaDescription', 'path', 'visible', 'searchVisible'],
    metaDescription: '',
    metaTitle: target?.name ?? `${input.targetKind} ${input.targetRef}`,
    pageTitle: target?.name ?? `${input.targetKind} ${input.targetRef}`,
    path: target?.previewUrl ?? '',
    searchVisible: true,
    visible: true,
  };
}

/** Creates a metadata snapshot with update values overlaid on existing fields. */
function mergeTargetMetadata(current: TargetMetadataSnapshot, metadata: TargetMetadataUpdate): TargetMetadataSnapshot {
  return {
    ...current,
    ...(metadata.metaDescription !== undefined ? { metaDescription: metadata.metaDescription } : {}),
    ...(metadata.metaTitle !== undefined ? { metaTitle: metadata.metaTitle } : {}),
    ...(metadata.pageTitle !== undefined ? { pageTitle: metadata.pageTitle } : {}),
    ...(metadata.path !== undefined ? { path: metadata.path } : {}),
    ...(metadata.searchVisible !== undefined ? { searchVisible: metadata.searchVisible } : {}),
    ...(metadata.visible !== undefined ? { visible: metadata.visible } : {}),
  };
}

/** Narrows publish target rows to entity kinds that can be component bindings. */
function isBindingTargetKind(kind: CanvasTargetKind): kind is BindingTargetKind {
  return kind === 'product' || kind === 'category' || kind === 'blog_post';
}

/**
 * Local adapter that records target writes without touching BigCommerce. It
 * provides the same method boundary the production adapters will implement.
 */
export class FixtureCanvasTargetAdapter implements CanvasTargetAdapter {
  async listBindingOptions(_storeHash: string, channelId: number): Promise<CanvasBindingOption[]> {
    return [
      ...fixtureTargets
        .filter((target): target is CanvasTargetSummary & { kind: BindingTargetKind } => target.channelId === channelId && isBindingTargetKind(target.kind))
        .map((target): CanvasBindingOption => ({
          kind: target.kind,
          label: target.name,
          ref: target.ref,
          ...(target.previewUrl ? { url: target.previewUrl } : {}),
        })),
      ...fixtureBrandBindings,
    ];
  }

  async listTargets(_storeHash: string, channelId: number): Promise<CanvasTargetSummary[]> {
    return fixtureTargets.filter((target) => target.channelId === channelId);
  }

  async readTargetField(input: TargetReadInput): Promise<TargetFieldSnapshot> {
    const target = fixtureTargets.find((item) => item.channelId === input.channelId && item.kind === input.targetKind && item.ref === input.targetRef);
    const stored = fixtureWrites.get(fixtureWriteKey(input));

    return {
      fieldBody: stored?.markerHtml ?? '',
      previewUrl: target?.previewUrl ?? null,
      targetKind: input.targetKind,
      targetRef: input.targetRef,
    };
  }

  async readTargetMetadata(input: TargetReadInput): Promise<TargetMetadataSnapshot> {
    const target = fixtureTargets.find((item) => item.channelId === input.channelId && item.kind === input.targetKind && item.ref === input.targetRef);
    return fixtureMetadata.get(fixtureWriteKey(input)) ?? fixtureDefaultMetadata(target, input);
  }

  async writeTargetMetadata(input: TargetReadInput, metadata: TargetMetadataUpdate): Promise<TargetMetadataSnapshot> {
    const current = await this.readTargetMetadata(input);
    const next = mergeTargetMetadata(current, metadata);
    fixtureMetadata.set(fixtureWriteKey(input), next);

    const target = fixtureTargets.find((item) => item.channelId === input.channelId && item.kind === input.targetKind && item.ref === input.targetRef);
    if (target) {
      target.name = next.pageTitle || next.metaTitle || target.name;
      target.previewUrl = next.path || target.previewUrl;
    }

    return next;
  }

  async writeTarget(input: TargetWriteInput): Promise<TargetWriteResult> {
    const descriptor = TARGET_PUBLISH_DESCRIPTORS[input.targetKind];
    const target = fixtureTargets.find((item) => item.channelId === input.channelId && item.kind === input.targetKind && item.ref === input.targetRef);
    const existingWidgetMapping = input.targetKind === 'widget' ? input.widgetMapping : null;
    const result: TargetWriteResult = {
      fieldName: input.fieldName,
      previewUrl: target?.previewUrl ?? null,
      scopeMode: descriptor.scopeMode,
      targetKind: input.targetKind,
      targetRef: input.targetRef,
      updatedAt: new Date().toISOString(),
      widgetMapping: input.targetKind === 'widget'
        ? {
          configurationUuid: existingWidgetMapping?.configurationUuid ?? `fixture_widget_${input.targetRef}`,
          placementUuid: existingWidgetMapping?.placementUuid ?? `fixture_placement_${input.targetRef}`,
          templateUuid: existingWidgetMapping?.templateUuid ?? `fixture_template_${input.targetRef}`,
        }
        : undefined,
    };

    fixtureWrites.set(fixtureWriteKey(input), { ...result, markerHtml: input.markerHtml });
    return result;
  }
}

/**
 * Minimal authenticated BigCommerce REST client. Tokens are resolved server-side
 * by caller-supplied providers so routes never expose credentials to the client.
 */
export class BigCommerceApiTargetClient implements BigCommerceTargetClient {
  constructor(
    private readonly accessTokenProvider: BigCommerceAccessTokenProvider,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async request<T>(storeHash: string, input: BigCommerceRequestInput): Promise<T> {
    const accessToken = await this.accessTokenProvider(storeHash);
    if (!accessToken) throw new Error('Missing BigCommerce access token.');

    const response = await this.fetcher(`https://api.bigcommerce.com/stores/${storeHash}${input.path}`, {
      body: input.body ? JSON.stringify(input.body) : undefined,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'x-auth-token': accessToken,
      },
      method: input.method,
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new BigCommerceApiError(`BigCommerce request failed with ${response.status}: ${body || response.statusText}`, response.status, body);
    }

    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }
}

/** Base class for target adapters that will call BigCommerce REST APIs. */
abstract class BigCommerceRestTargetAdapter implements CanvasTargetAdapter {
  constructor(protected readonly client: BigCommerceTargetClient) {}

  async listBindingOptions(_storeHash: string, _channelId: number): Promise<CanvasBindingOption[]> {
    return [];
  }

  async listTargets(_storeHash: string, _channelId: number): Promise<CanvasTargetSummary[]> {
    throw new Error(`${this.constructor.name} target discovery is not implemented yet.`);
  }

  abstract readTargetField(input: TargetReadInput): Promise<TargetFieldSnapshot>;

  abstract readTargetMetadata(input: TargetReadInput): Promise<TargetMetadataSnapshot>;

  abstract writeTargetMetadata(input: TargetReadInput, metadata: TargetMetadataUpdate): Promise<TargetMetadataSnapshot>;

  abstract writeTarget(input: TargetWriteInput): Promise<TargetWriteResult>;

  /** Shared response mapper after a target-specific BigCommerce field update. */
  protected writeResult(input: TargetWriteInput, previewUrl: string | null = null): TargetWriteResult {
    const descriptor = TARGET_PUBLISH_DESCRIPTORS[input.targetKind];
    return {
      fieldName: input.fieldName,
      previewUrl,
      scopeMode: descriptor.scopeMode,
      targetKind: input.targetKind,
      targetRef: input.targetRef,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Reads all v3 pages for selector lists. BC returns pagination metadata in
   * `meta.pagination`; if absent, the first response is treated as complete.
   */
  protected async listPaginated<T>(storeHash: string, path: string): Promise<T[]> {
    const firstPath = withQueryParam(path, 'page', '1');
    const first = await this.client.request<BigCommercePaginatedResponse<T>>(storeHash, {
      method: 'GET',
      path: firstPath,
    });
    const totalPages = first.meta?.pagination?.total_pages ?? 1;
    const items = [...unwrapList(first)];

    for (let page = 2; page <= totalPages; page += 1) {
      const response = await this.client.request<BigCommercePaginatedResponse<T>>(storeHash, {
        method: 'GET',
        path: withQueryParam(path, 'page', String(page)),
      });
      items.push(...unwrapList(response));
    }

    return items;
  }
}

/** BigCommerce brand selector adapter. Brands are binding options, not publish targets. */
export class BigCommerceBrandBindingAdapter {
  constructor(private readonly client: BigCommerceTargetClient) {}

  async listBindingOptions(storeHash: string): Promise<CanvasBindingOption[]> {
    const brands = await this.listPaginated<BigCommerceBrand>(storeHash, '/v3/catalog/brands?limit=250');

    return brands.map((brand) => ({
      kind: 'brand',
      label: brand.name,
      ref: String(brand.id),
      ...(brand.custom_url?.url ? { url: brand.custom_url.url } : {}),
    }));
  }

  /**
   * Reads all v3 brand pages. Kept local to this adapter so brands do not
   * become target records or publish descriptors.
   */
  private async listPaginated<T>(storeHash: string, path: string): Promise<T[]> {
    const firstPath = withQueryParam(path, 'page', '1');
    const first = await this.client.request<BigCommercePaginatedResponse<T>>(storeHash, {
      method: 'GET',
      path: firstPath,
    });
    const totalPages = first.meta?.pagination?.total_pages ?? 1;
    const items = [...unwrapList(first)];

    for (let page = 2; page <= totalPages; page += 1) {
      const response = await this.client.request<BigCommercePaginatedResponse<T>>(storeHash, {
        method: 'GET',
        path: withQueryParam(path, 'page', String(page)),
      });
      items.push(...unwrapList(response));
    }

    return items;
  }
}

/** BigCommerce Content Pages adapter placeholder. */
export class BigCommerceContentPageAdapter extends BigCommerceRestTargetAdapter {
  async listTargets(storeHash: string, channelId: number): Promise<CanvasTargetSummary[]> {
    const response = await this.client.request<BigCommerceListResponse<BigCommerceContentPage>>(storeHash, {
      method: 'GET',
      path: `/v3/content/pages?channel_id=${encodeURIComponent(String(channelId))}&limit=250`,
    });

    return unwrapList(response).map((page) => ({
      channelId,
      kind: 'content_page',
      name: page.name ?? page.title ?? `Page ${page.id}`,
      previewUrl: page.url ?? null,
      ref: String(page.id),
      scopeMode: 'channel',
      status: page.body?.includes('ap-canvas:start') ? 'published' : 'unmanaged',
    }));
  }

  async readTargetField(input: TargetReadInput): Promise<TargetFieldSnapshot> {
    const response = await this.client.request<{ data?: BigCommerceContentPage }>(input.storeHash, {
      method: 'GET',
      path: `/v3/content/pages/${encodeURIComponent(input.targetRef)}?channel_id=${encodeURIComponent(String(input.channelId))}`,
    });
    const page = response.data;

    return {
      fieldBody: page?.body ?? '',
      previewUrl: page?.url ?? null,
      targetKind: input.targetKind,
      targetRef: input.targetRef,
    };
  }

  async readTargetMetadata(input: TargetReadInput): Promise<TargetMetadataSnapshot> {
    const response = await this.client.request<{ data?: BigCommerceContentPage }>(input.storeHash, {
      method: 'GET',
      path: `/v3/content/pages/${encodeURIComponent(input.targetRef)}?channel_id=${encodeURIComponent(String(input.channelId))}`,
    });
    const page = response.data;

    return {
      editableFields: ['pageTitle', 'metaTitle', 'metaDescription', 'path', 'visible', 'searchVisible'],
      metaDescription: page?.meta_description ?? '',
      metaTitle: page?.meta_title ?? page?.title ?? page?.name ?? '',
      pageTitle: page?.name ?? page?.title ?? '',
      path: page?.url ?? '',
      searchVisible: true,
      visible: page?.is_visible ?? true,
    };
  }

  async writeTargetMetadata(input: TargetReadInput, metadata: TargetMetadataUpdate): Promise<TargetMetadataSnapshot> {
    await this.client.request(input.storeHash, {
      body: {
        channel_id: input.channelId,
        type: 'page',
        ...(metadata.metaDescription !== undefined ? { meta_description: metadata.metaDescription } : {}),
        ...(metadata.metaTitle !== undefined ? { meta_title: metadata.metaTitle, title: metadata.metaTitle } : {}),
        ...(metadata.pageTitle !== undefined ? { name: metadata.pageTitle } : {}),
        ...(metadata.path !== undefined ? { url: metadata.path } : {}),
        ...(metadata.visible !== undefined ? { is_visible: metadata.visible } : {}),
      },
      method: 'PUT',
      path: `/v3/content/pages/${encodeURIComponent(input.targetRef)}`,
    });

    return this.readTargetMetadata(input);
  }

  async writeTarget(input: TargetWriteInput): Promise<TargetWriteResult> {
    await this.client.request(input.storeHash, {
      body: { body: input.markerHtml, channel_id: input.channelId, type: 'page' },
      method: 'PUT',
      path: `/v3/content/pages/${encodeURIComponent(input.targetRef)}`,
    });
    return this.writeResult(input);
  }
}

/** BigCommerce product description adapter placeholder. */
export class BigCommerceProductAdapter extends BigCommerceRestTargetAdapter {
  async listTargets(storeHash: string, channelId: number): Promise<CanvasTargetSummary[]> {
    const products = await this.listPaginated<BigCommerceCatalogEntity>(storeHash, '/v3/catalog/products?limit=250');

    return products.map((product) => ({
      channelId,
      kind: 'product',
      name: product.name,
      previewUrl: product.custom_url?.url ?? null,
      ref: String(product.id),
      scopeMode: 'storewide',
      status: product.description?.includes('ap-canvas:start') ? 'published' : 'unmanaged',
    }));
  }

  async readTargetField(input: TargetReadInput): Promise<TargetFieldSnapshot> {
    const response = await this.client.request<{ data?: BigCommerceCatalogEntity }>(input.storeHash, {
      method: 'GET',
      path: `/v3/catalog/products/${encodeURIComponent(input.targetRef)}`,
    });
    const product = response.data;

    return {
      fieldBody: product?.description ?? '',
      previewUrl: product?.custom_url?.url ?? null,
      targetKind: input.targetKind,
      targetRef: input.targetRef,
    };
  }

  async readTargetMetadata(input: TargetReadInput): Promise<TargetMetadataSnapshot> {
    const response = await this.client.request<{ data?: BigCommerceCatalogEntity }>(input.storeHash, {
      method: 'GET',
      path: `/v3/catalog/products/${encodeURIComponent(input.targetRef)}`,
    });
    const product = response.data;

    return {
      editableFields: ['pageTitle', 'metaTitle', 'metaDescription', 'path', 'visible', 'searchVisible'],
      metaDescription: product?.meta_description ?? '',
      metaTitle: product?.page_title ?? product?.name ?? '',
      pageTitle: product?.name ?? '',
      path: product?.custom_url?.url ?? '',
      searchVisible: true,
      visible: product?.is_visible ?? true,
    };
  }

  async writeTargetMetadata(input: TargetReadInput, metadata: TargetMetadataUpdate): Promise<TargetMetadataSnapshot> {
    await this.client.request(input.storeHash, {
      body: {
        ...(metadata.metaDescription !== undefined ? { meta_description: metadata.metaDescription } : {}),
        ...(metadata.metaTitle !== undefined ? { page_title: metadata.metaTitle } : {}),
        ...(metadata.pageTitle !== undefined ? { name: metadata.pageTitle } : {}),
        ...(metadata.path !== undefined ? { custom_url: { url: metadata.path } } : {}),
        ...(metadata.visible !== undefined ? { is_visible: metadata.visible } : {}),
      },
      method: 'PUT',
      path: `/v3/catalog/products/${encodeURIComponent(input.targetRef)}`,
    });

    return this.readTargetMetadata(input);
  }

  async writeTarget(input: TargetWriteInput): Promise<TargetWriteResult> {
    await this.client.request(input.storeHash, {
      body: { description: input.markerHtml },
      method: 'PUT',
      path: `/v3/catalog/products/${encodeURIComponent(input.targetRef)}`,
    });
    return this.writeResult(input);
  }
}

/** BigCommerce category description adapter placeholder. */
export class BigCommerceCategoryAdapter extends BigCommerceRestTargetAdapter {
  async listTargets(storeHash: string, channelId: number): Promise<CanvasTargetSummary[]> {
    const categories = await this.listPaginated<BigCommerceCatalogEntity>(storeHash, '/v3/catalog/categories?limit=250');

    return categories.map((category) => ({
      channelId,
      kind: 'category',
      name: category.name,
      previewUrl: category.custom_url?.url ?? null,
      ref: String(category.id),
      scopeMode: 'storewide',
      status: category.description?.includes('ap-canvas:start') ? 'published' : 'unmanaged',
    }));
  }

  async readTargetField(input: TargetReadInput): Promise<TargetFieldSnapshot> {
    const response = await this.client.request<{ data?: BigCommerceCatalogEntity }>(input.storeHash, {
      method: 'GET',
      path: `/v3/catalog/categories/${encodeURIComponent(input.targetRef)}`,
    });
    const category = response.data;

    return {
      fieldBody: category?.description ?? '',
      previewUrl: category?.custom_url?.url ?? null,
      targetKind: input.targetKind,
      targetRef: input.targetRef,
    };
  }

  async readTargetMetadata(input: TargetReadInput): Promise<TargetMetadataSnapshot> {
    const response = await this.client.request<{ data?: BigCommerceCatalogEntity }>(input.storeHash, {
      method: 'GET',
      path: `/v3/catalog/categories/${encodeURIComponent(input.targetRef)}`,
    });
    const category = response.data;

    return {
      editableFields: ['pageTitle', 'metaTitle', 'metaDescription', 'path', 'visible', 'searchVisible'],
      metaDescription: category?.meta_description ?? '',
      metaTitle: category?.page_title ?? category?.name ?? '',
      pageTitle: category?.name ?? '',
      path: category?.custom_url?.url ?? '',
      searchVisible: true,
      visible: category?.is_visible ?? true,
    };
  }

  async writeTargetMetadata(input: TargetReadInput, metadata: TargetMetadataUpdate): Promise<TargetMetadataSnapshot> {
    await this.client.request(input.storeHash, {
      body: {
        ...(metadata.metaDescription !== undefined ? { meta_description: metadata.metaDescription } : {}),
        ...(metadata.metaTitle !== undefined ? { page_title: metadata.metaTitle } : {}),
        ...(metadata.pageTitle !== undefined ? { name: metadata.pageTitle } : {}),
        ...(metadata.path !== undefined ? { custom_url: { url: metadata.path } } : {}),
        ...(metadata.visible !== undefined ? { is_visible: metadata.visible } : {}),
      },
      method: 'PUT',
      path: `/v3/catalog/categories/${encodeURIComponent(input.targetRef)}`,
    });

    return this.readTargetMetadata(input);
  }

  async writeTarget(input: TargetWriteInput): Promise<TargetWriteResult> {
    await this.client.request(input.storeHash, {
      body: { description: input.markerHtml },
      method: 'PUT',
      path: `/v3/catalog/categories/${encodeURIComponent(input.targetRef)}`,
    });
    return this.writeResult(input);
  }
}

/** BigCommerce blog post body adapter placeholder. */
export class BigCommerceBlogPostAdapter extends BigCommerceRestTargetAdapter {
  async listTargets(storeHash: string, channelId: number): Promise<CanvasTargetSummary[]> {
    const response = await this.client.request<BigCommerceBlogPost[]>(storeHash, {
      method: 'GET',
      path: '/v2/blog/posts?limit=250',
    });

    return unwrapList(response).map((post) => ({
      channelId,
      kind: 'blog_post',
      name: post.title,
      previewUrl: post.preview_url ?? post.url ?? null,
      ref: String(post.id),
      scopeMode: 'storewide',
      status: post.body?.includes('ap-canvas:start') ? 'published' : 'unmanaged',
    }));
  }

  async readTargetField(input: TargetReadInput): Promise<TargetFieldSnapshot> {
    const post = await this.client.request<BigCommerceBlogPost>(input.storeHash, {
      method: 'GET',
      path: `/v2/blog/posts/${encodeURIComponent(input.targetRef)}`,
    });

    return {
      fieldBody: post.body ?? '',
      previewUrl: post.preview_url ?? post.url ?? null,
      targetKind: input.targetKind,
      targetRef: input.targetRef,
    };
  }

  async readTargetMetadata(input: TargetReadInput): Promise<TargetMetadataSnapshot> {
    const post = await this.client.request<BigCommerceBlogPost>(input.storeHash, {
      method: 'GET',
      path: `/v2/blog/posts/${encodeURIComponent(input.targetRef)}`,
    });

    return {
      editableFields: ['pageTitle', 'metaTitle', 'metaDescription', 'path', 'visible', 'searchVisible'],
      metaDescription: post.meta_description ?? '',
      metaTitle: post.title,
      pageTitle: post.title,
      path: post.url ?? post.preview_url ?? '',
      searchVisible: true,
      visible: post.is_published ?? true,
    };
  }

  async writeTargetMetadata(input: TargetReadInput, metadata: TargetMetadataUpdate): Promise<TargetMetadataSnapshot> {
    await this.client.request(input.storeHash, {
      body: {
        ...(metadata.metaDescription !== undefined ? { meta_description: metadata.metaDescription } : {}),
        ...(metadata.metaTitle !== undefined ? { title: metadata.metaTitle } : {}),
        ...(metadata.pageTitle !== undefined ? { title: metadata.pageTitle } : {}),
        ...(metadata.path !== undefined ? { url: metadata.path } : {}),
        ...(metadata.visible !== undefined ? { is_published: metadata.visible } : {}),
      },
      method: 'PUT',
      path: `/v2/blog/posts/${encodeURIComponent(input.targetRef)}`,
    });

    return this.readTargetMetadata(input);
  }

  async writeTarget(input: TargetWriteInput): Promise<TargetWriteResult> {
    await this.client.request(input.storeHash, {
      body: { body: input.markerHtml },
      method: 'PUT',
      path: `/v2/blog/posts/${encodeURIComponent(input.targetRef)}`,
    });
    return this.writeResult(input);
  }
}

/** BigCommerce widget template/configuration/placement adapter placeholder. */
export class BigCommerceWidgetAdapter extends BigCommerceRestTargetAdapter {
  async listTargets(storeHash: string, channelId: number): Promise<CanvasTargetSummary[]> {
    const templates = await this.listPaginated<BigCommerceWidgetTemplate>(storeHash, `/v3/content/widget-templates?channel_id:in=${encodeURIComponent(String(channelId))}`);

    return templates.map((template) => ({
      channelId,
      kind: 'widget',
      name: template.name ?? `Widget ${template.uuid}`,
      previewUrl: null,
      ref: template.uuid,
      scopeMode: 'channel',
      status: 'published',
    }));
  }

  async readTargetField(input: TargetReadInput): Promise<TargetFieldSnapshot> {
    return {
      fieldBody: '',
      previewUrl: null,
      targetKind: input.targetKind,
      targetRef: input.targetRef,
    };
  }

  async readTargetMetadata(input: TargetReadInput): Promise<TargetMetadataSnapshot> {
    return {
      editableFields: ['pageTitle'],
      metaDescription: '',
      metaTitle: `Widget ${input.targetRef}`,
      pageTitle: `Widget ${input.targetRef}`,
      path: '',
      searchVisible: false,
      visible: true,
    };
  }

  async writeTargetMetadata(input: TargetReadInput, metadata: TargetMetadataUpdate): Promise<TargetMetadataSnapshot> {
    const current = await this.readTargetMetadata(input);
    return mergeTargetMetadata(current, metadata);
  }

  async writeTarget(input: TargetWriteInput): Promise<TargetWriteResult> {
    if (input.widgetMapping?.templateUuid) {
      try {
        await this.client.request(input.storeHash, {
          body: {
            channel_id: input.channelId,
            create_new_version: true,
            html: input.markerHtml,
            name: `Canvas V2 ${input.targetRef}`,
          },
          method: 'PUT',
          path: `/v3/content/widget-templates/${encodeURIComponent(input.widgetMapping.templateUuid)}`,
        });

        return await this.updateOrCreatePlacement(input, input.widgetMapping.templateUuid);
      } catch (error) {
        if (!isBigCommerceStatus(error, 404)) throw error;
      }
    }

    return this.createWidgetResources(input);
  }

  /** Creates all BC widget resources for the first publish or a stale template UUID. */
  private async createWidgetResources(input: TargetWriteInput): Promise<TargetWriteResult> {
    const template = await this.client.request<{ data?: { uuid?: string }; uuid?: string }>(input.storeHash, {
      body: {
        channel_id: input.channelId,
        html: input.markerHtml,
        name: `Canvas V2 ${input.targetRef}`,
      },
      method: 'POST',
      path: '/v3/content/widget-templates',
    });
    const templateUuid = template.data?.uuid ?? template.uuid ?? input.targetRef;

    const widget = await this.client.request<{ data?: { uuid?: string }; uuid?: string }>(input.storeHash, {
      body: {
        name: `Canvas V2 ${input.targetRef}`,
        widget_template_uuid: templateUuid,
      },
      method: 'POST',
      path: '/v3/content/widgets',
    });
    const widgetUuid = widget.data?.uuid ?? widget.uuid;

    let placementUuid: string | null = null;
    if (widgetUuid) {
      const placement = await this.client.request<{ data?: { uuid?: string }; uuid?: string }>(input.storeHash, {
        body: {
          channel_id: input.channelId,
          entity_id: input.targetRef,
          region: 'canvas_v2',
          status: 'active',
          widget_uuid: widgetUuid,
        },
        method: 'POST',
        path: '/v3/content/placements',
      });
      placementUuid = placement.data?.uuid ?? placement.uuid ?? null;
    }

    return {
      ...this.writeResult(input),
      widgetMapping: {
        configurationUuid: widgetUuid ?? null,
        placementUuid,
        templateUuid,
      },
    };
  }

  /** Updates the saved placement, recreating it if BigCommerce deleted it externally. */
  private async updateOrCreatePlacement(input: TargetWriteInput, templateUuid: string): Promise<TargetWriteResult> {
    if (!input.widgetMapping?.configurationUuid) {
      return this.createWidgetInstanceAndPlacement(input, templateUuid);
    }

    if (input.widgetMapping.placementUuid) {
      try {
        await this.client.request(input.storeHash, {
          body: {
            channel_id: input.channelId,
            entity_id: input.targetRef,
            region: 'canvas_v2',
            status: 'active',
            widget_uuid: input.widgetMapping.configurationUuid,
          },
          method: 'PUT',
          path: `/v3/content/placements/${encodeURIComponent(input.widgetMapping.placementUuid)}`,
        });

        return {
          ...this.writeResult(input),
          widgetMapping: {
            configurationUuid: input.widgetMapping.configurationUuid,
            placementUuid: input.widgetMapping.placementUuid,
            templateUuid,
          },
        };
      } catch (error) {
        if (!isBigCommerceStatus(error, 404)) throw error;
      }
    }

    const placementUuid = await this.createPlacement(input, input.widgetMapping.configurationUuid);
    return {
      ...this.writeResult(input),
      widgetMapping: {
        configurationUuid: input.widgetMapping.configurationUuid,
        placementUuid,
        templateUuid,
      },
    };
  }

  /** Creates a widget instance and placement for an existing template UUID. */
  private async createWidgetInstanceAndPlacement(input: TargetWriteInput, templateUuid: string): Promise<TargetWriteResult> {
    const widget = await this.client.request<{ data?: { uuid?: string }; uuid?: string }>(input.storeHash, {
      body: {
        name: `Canvas V2 ${input.targetRef}`,
        widget_template_uuid: templateUuid,
      },
      method: 'POST',
      path: '/v3/content/widgets',
    });
    const widgetUuid = widget.data?.uuid ?? widget.uuid;
    const placementUuid = widgetUuid ? await this.createPlacement(input, widgetUuid) : null;

    return {
      ...this.writeResult(input),
      widgetMapping: {
        configurationUuid: widgetUuid ?? null,
        placementUuid,
        templateUuid,
      },
    };
  }

  /** Creates the Page Builder placement that renders a Canvas widget instance. */
  private async createPlacement(input: TargetWriteInput, widgetUuid: string): Promise<string | null> {
    const placement = await this.client.request<{ data?: { uuid?: string }; uuid?: string }>(input.storeHash, {
      body: {
        channel_id: input.channelId,
        entity_id: input.targetRef,
        region: 'canvas_v2',
        status: 'active',
        widget_uuid: widgetUuid,
      },
      method: 'POST',
      path: '/v3/content/placements',
    });

    return placement.data?.uuid ?? placement.uuid ?? null;
  }
}

/** Detects BigCommerce response statuses across native and mocked clients. */
function isBigCommerceStatus(error: unknown, status: number): boolean {
  const candidate = error as { response?: { status?: unknown }; status?: unknown; statusCode?: unknown };
  return candidate?.status === status || candidate?.statusCode === status || candidate?.response?.status === status;
}

/** Routes discovery and writes across the target-specific BigCommerce adapters. */
export class BigCommerceCompositeTargetAdapter implements CanvasTargetAdapter {
  private readonly adapters: Record<CanvasTargetKind, CanvasTargetAdapter>;
  private readonly brandBindings: BigCommerceBrandBindingAdapter;

  constructor(client: BigCommerceTargetClient) {
    this.adapters = {
      blog_post: new BigCommerceBlogPostAdapter(client),
      category: new BigCommerceCategoryAdapter(client),
      content_page: new BigCommerceContentPageAdapter(client),
      product: new BigCommerceProductAdapter(client),
      widget: new BigCommerceWidgetAdapter(client),
    };
    this.brandBindings = new BigCommerceBrandBindingAdapter(client);
  }

  async listBindingOptions(storeHash: string, channelId: number): Promise<CanvasBindingOption[]> {
    const [targets, brands] = await Promise.all([
      this.listTargets(storeHash, channelId),
      this.brandBindings.listBindingOptions(storeHash).catch(() => []),
    ]);

    return [
      ...targets
        .filter((target): target is CanvasTargetSummary & { kind: BindingTargetKind } => isBindingTargetKind(target.kind))
        .map((target): CanvasBindingOption => ({ kind: target.kind, label: target.name, ref: target.ref })),
      ...brands,
    ];
  }

  async listTargets(storeHash: string, channelId: number): Promise<CanvasTargetSummary[]> {
    const groups = await Promise.allSettled(Object.values(this.adapters).map((adapter) => adapter.listTargets(storeHash, channelId)));
    const targets = groups.flatMap((group) => group.status === 'fulfilled' ? group.value : []);
    if (targets.length > 0) return targets;

    const firstError = groups.find((group) => group.status === 'rejected');
    if (firstError?.status === 'rejected') throw firstError.reason;
    return [];
  }

  async readTargetField(input: TargetReadInput): Promise<TargetFieldSnapshot> {
    return this.adapters[input.targetKind].readTargetField(input);
  }

  async readTargetMetadata(input: TargetReadInput): Promise<TargetMetadataSnapshot> {
    return this.adapters[input.targetKind].readTargetMetadata(input);
  }

  async writeTargetMetadata(input: TargetReadInput, metadata: TargetMetadataUpdate): Promise<TargetMetadataSnapshot> {
    return this.adapters[input.targetKind].writeTargetMetadata(input, metadata);
  }

  async writeTarget(input: TargetWriteInput): Promise<TargetWriteResult> {
    return this.adapters[input.targetKind].writeTarget(input);
  }
}

/** Returns the active target adapter for the current runtime. */
export function getCanvasTargetAdapter(accessToken: string | null = null): CanvasTargetAdapter {
  if (isBigCommerceRuntimeMode()) {
    if (!accessToken) {
      throw new CanvasRuntimeError(401, 'BigCommerce live mode requires an authenticated store token.');
    }
    return new BigCommerceCompositeTargetAdapter(new BigCommerceApiTargetClient(async () => accessToken));
  }

  fixtureAdapter ??= new FixtureCanvasTargetAdapter();
  return fixtureAdapter;
}
