import type { WidgetNode, LayoutNode, Region } from './content';

/**
 * Client/server contract for duplication requests. The Pro editor now prefers the
 * `finalRegions` draft payload, while `selectedWidgets` remains for legacy callers.
 */
export interface DuplicateRequest {
  channelId: number;
  sourceTemplate: string;
  destTemplate?: string;
  sourceEntityId: string | null;
  destEntityId: string | null;
  newPageData?: {
    name: string;
    url: string;
    is_visible: boolean;
  };
  mode: 'full' | 'selective';
  /** New selective flow: send the full ordered destination regions built from the draft. */
  finalRegions?: Region[];
  /** Legacy selective flow: per-item selections (used when finalRegions is absent). */
  selectedWidgets?: ItemSelection[];
  /** Only used for full-copy mode (or legacy selective). Ignored when finalRegions is provided. */
  mergeStrategy: 'overwrite' | 'merge' | 'smart';
  /** When true, copies meta_title, meta_description, and search_keywords from the source page. */
  copySeo?: boolean;
  /** Reserved for future cross-channel duplication. Currently rejected by the route if it differs from channelId. */
  destChannelId?: number | null;
}

// Generalized selection — carries either a WidgetNode or a LayoutNode
export interface ItemSelection {
  sourceRegionName: string;
  targetRegionName: string;
  targetSortOrder: number;
  item: LayoutNode | WidgetNode;
}

// Backward-compatible alias (callers that import WidgetSelection still compile)
export type WidgetSelection = ItemSelection;

export interface DuplicateResponse {
  success: boolean;
  destEntityId: string;
  /** True when widget publish succeeded but SEO field copy failed. Client should warn. */
  seoFailed?: boolean;
  /**
   * URL slug of the destination page (e.g. `/about/`). Only present for `pages/page`
   * entities. Used by the client to build the Page Builder `redirectIframeUrl` deep-link.
   */
  destPageUrl?: string | null;
}
