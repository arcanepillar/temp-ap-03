/**
 * Shared content-model types that mirror the BigCommerce page-widgets APIs closely
 * enough for route handlers, services, and the client editor to talk about the same shape.
 */

export interface PageSnapshot {
  regions: Region[];
}

export interface Region {
  name: string;
  children: (LayoutNode | WidgetNode)[];
}

export interface LayoutNode {
  type: 'layout';
  layout_template_uuid: string;
  name: string;
  configuration: Record<string, unknown>;
  dropzones: Dropzone[];
}

export interface Dropzone {
  configuration: {
    allowedWidgets?: string[];
  };
  widgets: WidgetNode[];
}

export interface WidgetNode {
  type: 'widget';
  widget_template_uuid: string;
  version_uuid?: string;
  current_version_uuid?: string;
  name: string;
  description?: string;
  configuration: Record<string, unknown>;
  storefront_api_query_params?: Record<string, unknown>;
}

export interface FilteredSnapshot {
  regions: Region[];
  globalRegions: string[]; // names of excluded --global regions
}

export interface SnapshotParams {
  channelId: number;
  templateFile: string;
  entityId?: string | null;
}

export interface PublishPayload {
  channelId: number;
  templateFile: string;
  entityId?: string | null;
  regions: Region[];
}

export interface CreatePageData {
  type: string;
  name: string;
  url: string;
  is_visible: boolean;
  channel_id: number;
}

export interface TemplateInfo {
  label: string;
  entityType: string | null;
  entityApi: string | null;
}

/**
 * Template metadata drives selector labels plus whether a template requires an entity
 * picker and which downstream API shape that picker should query.
 */
export const TEMPLATE_CONFIG: Record<string, TemplateInfo> = {
  'pages/home':       { label: 'Home Page',      entityType: null,       entityApi: null },
  'pages/page':       { label: 'Web Pages',       entityType: 'page',     entityApi: '/v3/content/pages' },
  'pages/category':   { label: 'Category Pages',  entityType: 'category', entityApi: '/v3/catalog/categories' },
  'pages/product':    { label: 'Product Pages',   entityType: 'product',  entityApi: '/v3/catalog/products' },
  'pages/brand':      { label: 'Brand Pages',     entityType: 'brand',    entityApi: '/v3/catalog/brands' },
  'pages/blog-post':  { label: 'Blog Posts',      entityType: 'blog',     entityApi: '/v2/blog/posts' },
  'pages/contact-us': { label: 'Contact Page',    entityType: null,       entityApi: null },
};
