/**
 * @module client/App
 * Canvas V2 SPA root. The target browser belongs to the app shell; the editor
 * UI/functionality comes from `@arcane/canvas-editor/react`.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import type { CanvasBindingOption, CanvasQualitySnapshot, CanvasTargetKind } from '@arcane/canvas-editor';
import { Eye, ImagePlus, Maximize2, Square, Trash2, UploadCloud } from 'lucide-react';
import { canEditMediaAsset, createEditedImageFile, type CanvasImageEditMode } from './image-editing';

const CanvasEditorShell = lazy(() => import('@arcane/canvas-editor/react').then((module) => ({ default: module.CanvasEditorShell })));

interface Channel {
  id: number;
  name: string;
  siteUrl: string | null;
  status: string;
}

interface TargetSummary {
  channelId: number;
  kind: CanvasTargetKind;
  name: string;
  previewUrl: string | null;
  ref: string;
  scopeMode: 'channel' | 'storewide';
  status: 'draft' | 'published' | 'conflict' | 'unmanaged';
}

interface TargetMetadata {
  editableFields: Array<keyof TargetSettingsDraft>;
  metaDescription: string;
  metaTitle: string;
  pageTitle: string;
  path: string;
  searchVisible: boolean;
  visible: boolean;
}

interface ProjectLoadResult {
  draft: {
    projectData: Record<string, unknown>;
    savedAt: string;
  } | null;
  project: {
    projectData: Record<string, unknown>;
    quality: CanvasQualitySnapshot | null;
  } | null;
  storewideWarningRequired: boolean;
  target: TargetSummary | null;
  targetMetadata: TargetMetadata;
}

interface CustomBlockSummary {
  id: string;
  name: string;
  r2Key: string;
  thumbnail: string | null;
}

interface CustomBlockDetail {
  payload: {
    html: string;
  };
  summary: CustomBlockSummary;
}

interface RevisionSummary {
  publishedAt: string;
  revision: number;
  r2Key: string;
}

interface RevisionDetail extends RevisionSummary {
  compiled: {
    css: string;
    html: string;
    projectData: Record<string, unknown>;
  };
}

interface RestoredRevisionResult {
  draft: {
    projectData: Record<string, unknown>;
    savedAt: string;
  };
  revision: number;
}

interface MediaAsset {
  contentType: string;
  filename: string;
  id: string;
  key: string;
  publicUrl: string | null;
  size: number;
  status: 'pending' | 'ready';
}

interface MediaUploadIntent {
  asset: MediaAsset;
  headers: Record<string, string>;
  uploadUrl: string;
}

interface PlanUsageSummary {
  media: {
    currentBytes: number;
    limitBytes: number;
  };
  revisions: {
    limit: number;
  };
  targets: Array<{
    currentCount: number;
    kind: CanvasTargetKind;
    limit: number | null;
  }>;
  tier: string;
}

interface BillingPlan {
  description: string;
  label: string;
  monthlyCents: number;
  tier: string;
}

interface BillingCatalog {
  currentPlan: {
    billingStatus: string;
    tier: string;
  };
  plans: BillingPlan[];
}

interface BillingCheckout {
  checkoutUrl: string;
  devMode: boolean;
  tier: string;
}

interface LiveReadinessCheck {
  key: string;
  label: string;
  ok: boolean;
}

interface LiveReadinessReport {
  checks: LiveReadinessCheck[];
  mode: 'bigcommerce' | 'fixture';
  readyForBigCommerceSmoke: boolean;
}

type ShellView = 'billing' | 'settings' | 'targets';
type ThemeMode = 'dark' | 'light' | 'system';

const targetKindLabels: Record<CanvasTargetKind, string> = {
  blog_post: 'Blog Posts',
  category: 'Categories',
  content_page: 'Pages',
  product: 'Products',
  widget: 'Widgets',
};

interface CanvasAppSettings {
  defaultChannelId: number | null;
  fonts: Array<{
    family: string;
    stylesheetUrl: string;
  }>;
  themeMode: ThemeMode;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => ({ message: response.statusText })) as { message?: string };
    throw new Error(body.message ?? `HTTP ${response.status}`);
  }
  return response.json() as Promise<T>;
}

/** Formats quota byte counts for compact app-shell display. */
function formatBytes(bytes: number): string {
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(1)}GB`;
  if (bytes >= 1_048_576) return `${Math.round(bytes / 1_048_576)}MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${bytes}B`;
}

/** Returns a human-readable quota label for finite and unlimited target limits. */
function quotaLabel(currentCount: number, limit: number | null): string {
  return limit === null ? `${currentCount}/Unlimited` : `${currentCount}/${limit}`;
}

/** Presents BigCommerce target kind ids as merchant-facing labels. */
function targetKindLabel(kind: CanvasTargetKind): string {
  return targetKindLabels[kind];
}

/** Resolves relative BigCommerce preview paths against the active channel URL. */
export function resolvePreviewUrl(previewUrl: string | null, channelSiteUrl: string | null): string | null {
  if (!previewUrl) return null;
  if (/^https?:\/\//i.test(previewUrl)) return previewUrl;
  if (!channelSiteUrl) return previewUrl;

  try {
    return new URL(previewUrl, channelSiteUrl.endsWith('/') ? channelSiteUrl : `${channelSiteUrl}/`).toString();
  } catch {
    return previewUrl;
  }
}

/** Seeds the settings panel from the target summary when metadata failed to load. */
function createTargetSettingsDraft(target: TargetSummary, metadata?: TargetMetadata | null): TargetSettingsDraft {
  return {
    metaDescription: metadata?.metaDescription ?? '',
    metaTitle: metadata?.metaTitle ?? target.name,
    pageTitle: metadata?.pageTitle ?? target.name,
    path: metadata?.path ?? target.previewUrl ?? '',
    searchVisible: metadata?.searchVisible ?? true,
    visible: metadata?.visible ?? true,
  };
}

/** Combines stored revision output into an isolated iframe preview document. */
function buildRevisionPreviewSrcDoc(revision: RevisionDetail): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${revision.compiled.css}</style></head><body>${revision.compiled.html}</body></html>`;
}

/** Main Canvas V2 app shell with target selection and editor routing. */
export function App() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [billingCatalog, setBillingCatalog] = useState<BillingCatalog | null>(null);
  const [channelId, setChannelId] = useState(1);
  const [kindFilter, setKindFilter] = useState<'all' | CanvasTargetKind>('all');
  const [shellView, setShellView] = useState<ShellView>('targets');
  const [targets, setTargets] = useState<TargetSummary[]>([]);
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [targetsLoading, setTargetsLoading] = useState(false);
  const [targetQuery, setTargetQuery] = useState('');
  const [activeTarget, setActiveTarget] = useState<TargetSummary | null>(null);
  const [bindingOptions, setBindingOptions] = useState<CanvasBindingOption[]>([]);
  const [customBlocks, setCustomBlocks] = useState<CustomBlockSummary[]>([]);
  const [customBlocksError, setCustomBlocksError] = useState<string | null>(null);
  const [customBlocksLoading, setCustomBlocksLoading] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [mediaAssetActions, setMediaAssetActions] = useState<Record<string, 'deleting' | 'editing'>>({});
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [planUsage, setPlanUsage] = useState<PlanUsageSummary | null>(null);
  const [project, setProject] = useState<ProjectLoadResult | null>(null);
  const [readiness, setReadiness] = useState<LiveReadinessReport | null>(null);
  const [revisions, setRevisions] = useState<RevisionSummary[]>([]);
  const [revisionsError, setRevisionsError] = useState<string | null>(null);
  const [revisionsLoading, setRevisionsLoading] = useState(false);
  const [settings, setSettings] = useState<CanvasAppSettings>({ defaultChannelId: null, fonts: [], themeMode: 'system' });
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Channel[]>('/api/channels').then((items) => {
      setChannels(items);
      if (settings.defaultChannelId && items.some((item) => item.id === settings.defaultChannelId)) {
        setChannelId(settings.defaultChannelId);
        return;
      }
      if (items[0]) setChannelId(items[0].id);
    }).catch((error) => setMessage(error instanceof Error ? error.message : String(error)));
  }, [settings.defaultChannelId]);

  useEffect(() => {
    apiFetch<CanvasAppSettings>('/api/settings')
      .then(setSettings)
      .catch((error) => setMessage(error instanceof Error ? error.message : String(error)));
  }, []);

  useEffect(() => {
    void refreshReadiness();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.themeMode;
  }, [settings.themeMode]);

  useEffect(() => {
    let cancelled = false;
    setTargetsLoading(true);
    setTargetsError(null);
    apiFetch<TargetSummary[]>(`/api/targets?channelId=${channelId}`)
      .then((items) => {
        if (!cancelled) setTargets(items);
      })
      .catch((error) => {
        if (!cancelled) {
          const messageText = error instanceof Error ? error.message : String(error);
          setTargetsError(messageText);
          setMessage(messageText);
        }
      })
      .finally(() => {
        if (!cancelled) setTargetsLoading(false);
      });
    void refreshPlanUsage(channelId);
    apiFetch<CanvasBindingOption[]>(`/api/bindings?channelId=${channelId}`)
      .then((items) => {
        if (!cancelled) setBindingOptions(items);
      })
      .catch((error) => {
        if (!cancelled) setMessage(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [channelId]);

  async function reloadTargets() {
    setTargetsLoading(true);
    setTargetsError(null);
    try {
      const [nextTargets, nextBindings] = await Promise.all([
        apiFetch<TargetSummary[]>(`/api/targets?channelId=${channelId}`),
        apiFetch<CanvasBindingOption[]>(`/api/bindings?channelId=${channelId}`),
      ]);
      setTargets(nextTargets);
      setBindingOptions(nextBindings);
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      setTargetsError(messageText);
      setMessage(messageText);
    } finally {
      setTargetsLoading(false);
    }
  }

  useEffect(() => {
    void reloadCustomBlocks();
  }, []);

  useEffect(() => {
    apiFetch<BillingCatalog>('/api/billing/catalog')
      .then(setBillingCatalog)
      .catch((error) => setMessage(error instanceof Error ? error.message : String(error)));
  }, []);

  useEffect(() => {
    void reloadMediaAssets();
  }, []);

  async function reloadCustomBlocks() {
    setCustomBlocksLoading(true);
    setCustomBlocksError(null);
    try {
      const blocks = await apiFetch<CustomBlockSummary[]>('/api/custom-blocks');
      setCustomBlocks(blocks);
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      setCustomBlocksError(messageText);
      setMessage(messageText);
    } finally {
      setCustomBlocksLoading(false);
    }
  }

  async function reloadMediaAssets() {
    setMediaLoading(true);
    setMediaError(null);
    try {
      const assets = await apiFetch<MediaAsset[]>('/api/media');
      setMediaAssets(assets);
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      setMediaError(messageText);
      setMessage(messageText);
    } finally {
      setMediaLoading(false);
    }
  }

  async function reloadRevisions(target = activeTarget) {
    if (!target) return;
    setRevisionsLoading(true);
    setRevisionsError(null);
    try {
      const loadedRevisions = await apiFetch<RevisionSummary[]>(`/api/projects/${target.kind}/${target.ref}/revisions?channelId=${target.channelId}`);
      setRevisions(loadedRevisions);
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      setRevisionsError(messageText);
      setMessage(messageText);
      throw error;
    } finally {
      setRevisionsLoading(false);
    }
  }

  async function openTarget(target: TargetSummary) {
    setActiveTarget(target);
    setProject(null);
    setRevisions([]);
    setRevisionsError(null);

    try {
      const loaded = await apiFetch<ProjectLoadResult>(`/api/projects/${target.kind}/${target.ref}?channelId=${target.channelId}`);
      setProject(loaded);
      setEditorKey((current) => current + 1);
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      setMessage(messageText);
      setActiveTarget(null);
      return;
    }

    try {
      await reloadRevisions(target);
    } catch {
      // The History panel owns revision retry; keep the editor open.
    }
  }

  async function refreshPlanUsage(nextChannelId = channelId) {
    const usage = await apiFetch<PlanUsageSummary>(`/api/plan?channelId=${nextChannelId}`);
    setPlanUsage(usage);
  }

  function updateTargetStatus(target: TargetSummary, status: TargetSummary['status']) {
    setTargets((current) => current.map((item) => (
      item.channelId === target.channelId && item.kind === target.kind && item.ref === target.ref
        ? { ...item, status }
        : item
    )));
    setActiveTarget((current) => current && current.channelId === target.channelId && current.kind === target.kind && current.ref === target.ref
      ? { ...current, status }
      : current);
  }

  async function refreshReadiness() {
    const report = await apiFetch<LiveReadinessReport>('/api/live-readiness');
    setReadiness(report);
  }

  async function saveTarget(payload: { css: string; html: string; projectData: Record<string, unknown> }) {
    if (!activeTarget) return;
    if (project?.storewideWarningRequired && !window.confirm('This BigCommerce field is storewide. Publish anyway?')) {
      return;
    }
    const result = await apiFetch<{ quality: CanvasQualitySnapshot }>(
      `/api/projects/${activeTarget.kind}/${activeTarget.ref}/publish?channelId=${activeTarget.channelId}`,
      {
        body: JSON.stringify({ compiled: payload }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      },
    );
    setProject((current) => current ? { ...current, draft: null, project: { projectData: payload.projectData, quality: result.quality } } : current);
    updateTargetStatus(activeTarget, 'published');
    let revisionRefreshFailed = false;
    try {
      await reloadRevisions(activeTarget);
    } catch {
      revisionRefreshFailed = true;
    }
    await refreshPlanUsage(activeTarget.channelId);
    if (!revisionRefreshFailed) setMessage('Saved and published.');
  }

  /** Persists BigCommerce metadata fields without changing the editor draft. */
  async function saveTargetMetadata(draft: TargetSettingsDraft) {
    if (!activeTarget) return;
    const saved = await apiFetch<TargetMetadata>(
      `/api/projects/${activeTarget.kind}/${activeTarget.ref}/metadata?channelId=${activeTarget.channelId}`,
      {
        body: JSON.stringify(draft),
        headers: { 'content-type': 'application/json' },
        method: 'PUT',
      },
    );
    setProject((current) => current ? { ...current, targetMetadata: saved } : current);
    setTargets((current) => current.map((target) => (
      target.channelId === activeTarget.channelId && target.kind === activeTarget.kind && target.ref === activeTarget.ref
        ? { ...target, name: saved.pageTitle || target.name, previewUrl: saved.path || target.previewUrl }
        : target
    )));
    setActiveTarget((current) => current ? {
      ...current,
      name: saved.pageTitle || current.name,
      previewUrl: saved.path || current.previewUrl,
    } : current);
    setMessage('Saved target settings.');
  }

  async function saveDraft(payload: { css: string; html: string; projectData: Record<string, unknown> }) {
    if (!activeTarget) return;
    const result = await apiFetch<{ savedAt: string }>(
      `/api/projects/${activeTarget.kind}/${activeTarget.ref}/draft?channelId=${activeTarget.channelId}`,
      {
        body: JSON.stringify({ compiled: payload }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      },
    );
    setProject((current) => current ? {
      ...current,
      draft: { projectData: payload.projectData, savedAt: result.savedAt },
    } : current);
    updateTargetStatus(activeTarget, 'draft');
    setMessage('Draft saved.');
  }

  async function saveBlock(payload: { css: string; html: string; projectData: Record<string, unknown> }) {
    const result = await apiFetch<CustomBlockSummary>('/api/custom-blocks', {
      body: JSON.stringify({
        name: activeTarget ? `${activeTarget.name} Block` : 'Saved Block',
        payload,
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });
    setMessage(`Saved block: ${result.name}`);
    setCustomBlocksError(null);
    setCustomBlocks((current) => [result, ...current]);
  }

  async function insertSavedBlock(block: CustomBlockSummary, insertHtml: (html: string) => void) {
    const detail = await apiFetch<CustomBlockDetail>(`/api/custom-blocks/${block.id}`);
    insertHtml(detail.payload.html);
    setMessage(`Inserted block: ${detail.summary.name}`);
  }

  /** Removes a reusable block from the merchant library without touching targets where it was already copied. */
  async function deleteSavedBlock(block: CustomBlockSummary) {
    await apiFetch<{ deleted: boolean }>(`/api/custom-blocks/${block.id}`, { method: 'DELETE' });
    setCustomBlocks((current) => current.filter((item) => item.id !== block.id));
    setCustomBlocksError(null);
    setMessage(`Deleted block: ${block.name}`);
  }

  async function reloadPublishedTarget() {
    if (!activeTarget) return;
    await apiFetch<{ key: string }>(`/api/projects/${activeTarget.kind}/${activeTarget.ref}/draft?channelId=${activeTarget.channelId}`, {
      headers: { 'content-type': 'application/json' },
      method: 'DELETE',
    });
    await openTarget(activeTarget);
    setMessage('Reloaded from published version.');
  }

  async function restoreRevision(revision: RevisionSummary) {
    if (!activeTarget) return;
    const restored = await apiFetch<RestoredRevisionResult>(
      `/api/projects/${activeTarget.kind}/${activeTarget.ref}/revisions/${revision.revision}/restore?channelId=${activeTarget.channelId}`,
      {
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      },
    );
    setProject((current) => current ? { ...current, draft: restored.draft } : current);
    setEditorKey((current) => current + 1);
    setMessage(`Loaded revision ${restored.revision} as draft.`);
  }

  /** Loads a revision payload for preview without mutating the current draft. */
  async function previewRevision(revision: RevisionSummary) {
    if (!activeTarget) throw new Error('Open a target before previewing history.');
    return apiFetch<RevisionDetail>(
      `/api/projects/${activeTarget.kind}/${activeTarget.ref}/revisions/${revision.revision}?channelId=${activeTarget.channelId}`,
    );
  }

  async function requestMediaUpload(file: File) {
    setMediaUploading(true);
    try {
      const intent = await apiFetch<MediaUploadIntent>('/api/media/presign', {
        body: JSON.stringify({
          contentType: file.type,
          filename: file.name,
          size: file.size,
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });
      const upload = await fetch(intent.uploadUrl, {
        body: file,
        headers: intent.headers,
        method: 'PUT',
      });
      if (!upload.ok) {
        throw new Error(`Media upload failed with HTTP ${upload.status}`);
      }

      const completed = await apiFetch<MediaAsset>(`/api/media/${intent.asset.id}/complete`, {
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });
      setMediaAssets((current) => [completed, ...current.filter((asset) => asset.id !== completed.id)]);
      setMediaError(null);
      await refreshPlanUsage();
      setMessage(`Added media: ${completed.filename}`);
      return completed;
    } finally {
      setMediaUploading(false);
    }
  }

  /**
   * Creates a transformed copy of a media asset and uploads it as a new asset.
   * The original is never mutated, which keeps already-published targets stable.
   */
  async function editMediaAsset(asset: MediaAsset, mode: CanvasImageEditMode) {
    setMediaAssetActions((current) => ({ ...current, [asset.id]: 'editing' }));
    try {
      const editedFile = await createEditedImageFile(asset, mode);
      const completed = await requestMediaUpload(editedFile);
      setMessage(`Created edited image: ${completed.filename}`);
    } finally {
      setMediaAssetActions((current) => {
        const next = { ...current };
        delete next[asset.id];
        return next;
      });
    }
  }

  async function deleteMediaAsset(asset: MediaAsset) {
    setMediaAssetActions((current) => ({ ...current, [asset.id]: 'deleting' }));
    try {
      await apiFetch<MediaAsset>(`/api/media/${asset.id}`, { method: 'DELETE' });
      setMediaAssets((current) => current.filter((item) => item.id !== asset.id));
      setMediaError(null);
      await refreshPlanUsage();
      setMessage(`Deleted media: ${asset.filename}`);
    } finally {
      setMediaAssetActions((current) => {
        const next = { ...current };
        delete next[asset.id];
        return next;
      });
    }
  }

  async function saveSettings(nextSettings: CanvasAppSettings) {
    const saved = await apiFetch<CanvasAppSettings>('/api/settings', {
      body: JSON.stringify(nextSettings),
      headers: { 'content-type': 'application/json' },
      method: 'PUT',
    });
    setSettings(saved);
    if (saved.defaultChannelId) setChannelId(saved.defaultChannelId);
    setMessage('Settings saved.');
  }

  async function changePlan(tier: string) {
    const checkout = await apiFetch<BillingCheckout>('/api/billing/checkout', {
      body: JSON.stringify({ tier }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });

    if (checkout.devMode) {
      await apiFetch('/api/billing/dev-activate', {
        body: JSON.stringify({ tier: checkout.tier }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });
      const [usage, catalog] = await Promise.all([
        apiFetch<PlanUsageSummary>(`/api/plan?channelId=${channelId}`),
        apiFetch<BillingCatalog>('/api/billing/catalog'),
      ]);
      setPlanUsage(usage);
      setBillingCatalog(catalog);
      setMessage(`Activated ${checkout.tier} in dev mode.`);
      return;
    }

    window.open(checkout.checkoutUrl, '_blank', 'noopener,noreferrer');
  }

  const visibleTargets = targets.filter((target) => {
    const matchesKind = kindFilter === 'all' || target.kind === kindFilter;
    const normalizedQuery = targetQuery.trim().toLowerCase();
    const matchesQuery = !normalizedQuery
      || target.name.toLowerCase().includes(normalizedQuery)
      || target.kind.toLowerCase().includes(normalizedQuery)
      || target.ref.toLowerCase().includes(normalizedQuery);
    return matchesKind && matchesQuery;
  });
  const activeChannel = channels.find((channel) => channel.id === (activeTarget?.channelId ?? channelId)) ?? null;
  const targetGroups = (['content_page', 'product', 'category', 'blog_post', 'widget'] as CanvasTargetKind[])
    .map((kind) => ({ kind, targets: visibleTargets.filter((target) => target.kind === kind) }))
    .filter((group) => group.targets.length > 0);
  const targetCounts = (['content_page', 'product', 'category', 'blog_post', 'widget'] as CanvasTargetKind[])
    .map((kind) => ({ kind, count: targets.filter((target) => target.kind === kind).length }));
  const readinessFailures = readiness?.checks.filter((check) => !check.ok) ?? [];

  if (activeTarget) {
    return (
      <Suspense fallback={<div className="canvas-shell canvas-shell__loading">Loading editor...</div>}>
        <CanvasEditorShell
          bindingOptions={bindingOptions}
          fonts={settings.fonts}
          key={editorKey}
          initialProject={project?.draft?.projectData ?? project?.project?.projectData ?? null}
          notice={message}
          onBack={() => {
            clearLocalE2eEditor();
            setActiveTarget(null);
            setProject(null);
            setRevisions([]);
          }}
          onEditor={exposeEditorForLocalE2e}
          onPreview={() => {
            const previewUrl = resolvePreviewUrl(activeTarget.previewUrl, activeChannel?.siteUrl ?? null);
            if (previewUrl) window.open(previewUrl, '_blank', 'noopener,noreferrer');
          }}
          onReload={() => void reloadPublishedTarget()}
          onSaveBlock={saveBlock}
          onSaveDraft={saveDraft}
          onSavePublish={saveTarget}
          onThemeModeChange={(themeMode) => setSettings((current) => ({ ...current, themeMode }))}
          quality={project?.project?.quality ?? null}
          themeMode={settings.themeMode}
          slots={{
            history: (
              <HistoryPanel
                error={revisionsError}
                isLoading={revisionsLoading}
                onPreview={(revision) => previewRevision(revision)}
                onRestore={(revision) => restoreRevision(revision)}
                onRetry={() => void reloadRevisions()}
                revisions={revisions}
              />
            ),
            media: ({ insertOrReplaceImage, selectedIsImage }) => (
              <MediaPanel
                assets={mediaAssets}
                assetActions={mediaAssetActions}
                error={mediaError}
                isLoading={mediaLoading}
                isUploading={mediaUploading}
                onDelete={(asset) => void deleteMediaAsset(asset)}
                onEdit={(asset, mode) => void editMediaAsset(asset, mode).catch((error) => setMessage(error instanceof Error ? error.message : String(error)))}
                onInsert={(asset) => {
                  if (!asset.publicUrl) {
                    setMessage('Media is not ready yet.');
                    return;
                  }
                  insertOrReplaceImage(asset.publicUrl, asset.filename);
                  setMessage(selectedIsImage ? `Replaced image: ${asset.filename}` : `Inserted media: ${asset.filename}`);
                }}
                onRetry={() => void reloadMediaAssets()}
                onUpload={(file) => void requestMediaUpload(file).catch((error) => setMessage(error instanceof Error ? error.message : String(error)))}
                replacingImage={selectedIsImage}
              />
            ),
            myBlocks: ({ insertHtml }) => (
              <MyBlocksPanel
                blocks={customBlocks}
                error={customBlocksError}
                isLoading={customBlocksLoading}
                onDelete={(block) => void deleteSavedBlock(block).catch((error) => setMessage(error instanceof Error ? error.message : String(error)))}
                onInsert={(block) => void insertSavedBlock(block, insertHtml).catch((error) => setMessage(error instanceof Error ? error.message : String(error)))}
                onRetry={() => void reloadCustomBlocks()}
              />
            ),
            settings: (
              <TargetSettingsPanel
                channel={activeChannel}
                draft={createTargetSettingsDraft(activeTarget, project?.targetMetadata ?? null)}
                editableFields={project?.targetMetadata.editableFields ?? []}
                target={activeTarget}
                onSave={(draft) => void saveTargetMetadata(draft).catch((error) => setMessage(error instanceof Error ? error.message : String(error)))}
              />
            ),
          }}
          targetTitle={activeTarget.name}
        />
      </Suspense>
    );
  }

  return (
    <main className="canvas-shell">
      <header className="canvas-shell__topbar">
        <div className="canvas-shell__brand">
          <strong>Canvas</strong>
          {planUsage ? <span>{planUsage.tier}</span> : null}
        </div>
        <div className="canvas-shell__header-actions">
          <label className="canvas-shell__channel">
            <span>Channel</span>
            <select value={channelId} onChange={(event) => setChannelId(Number(event.target.value))}>
              {channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}
            </select>
          </label>
          <button type="button" className="canvas-shell__billing-link" onClick={() => setShellView('billing')}>Billing</button>
        </div>
      </header>
      <nav className="canvas-shell__tabs" aria-label="Canvas sections">
        {([
          ['targets', 'Targets'],
          ['billing', 'Billing'],
          ['settings', 'Settings'],
        ] as Array<[ShellView, string]>).map(([view, label]) => (
          <button key={view} type="button" aria-pressed={shellView === view} onClick={() => setShellView(view)}>
            {label}
          </button>
        ))}
      </nav>
      {message ? <div className="canvas-shell__message">{message}</div> : null}
      {planUsage ? <PlanUsageStrip plan={planUsage} /> : null}
      {shellView === 'targets' ? (
        <section className="target-browser">
          <header className="target-browser__header">
            <div>
              <h1>BigCommerce Content</h1>
              <p>Select a page, catalog entity, blog post, or widget to edit in Canvas.</p>
            </div>
            <button type="button" onClick={() => void reloadTargets()} disabled={targetsLoading}>
              {targetsLoading ? 'Loading...' : 'Refresh'}
            </button>
          </header>
          {readiness && !readiness.readyForBigCommerceSmoke ? (
            <section className="readiness-banner">
              <div>
                <strong>{readiness.mode === 'bigcommerce' ? 'Live smoke is not fully ready' : 'Fixture mode is active'}</strong>
                <span>{readinessFailures.length} readiness check{readinessFailures.length === 1 ? '' : 's'} need attention.</span>
              </div>
              <button type="button" onClick={() => setShellView('settings')}>View Checks</button>
            </section>
          ) : null}
          <div className="target-browser__counts" aria-label="BigCommerce target counts">
            {targetCounts.map((item) => (
              <button
                key={item.kind}
                type="button"
                aria-pressed={kindFilter === item.kind}
                onClick={() => setKindFilter(kindFilter === item.kind ? 'all' : item.kind)}
              >
                <span>{targetKindLabel(item.kind)}</span>
                <strong>{item.count}</strong>
              </button>
            ))}
          </div>
          <section className="target-toolbar">
            <input
              type="search"
              placeholder="Search BigCommerce content"
              value={targetQuery}
              onChange={(event) => setTargetQuery(event.target.value)}
            />
            <select value={kindFilter} onChange={(event) => setKindFilter(event.target.value as 'all' | CanvasTargetKind)}>
              <option value="all">All target types</option>
              <option value="content_page">Pages</option>
              <option value="product">Products</option>
              <option value="category">Categories</option>
              <option value="blog_post">Blog posts</option>
              <option value="widget">Widgets</option>
            </select>
          </section>
          {targetsError ? (
            <div className="target-browser__error">
              <strong>Could not load BigCommerce content.</strong>
              <span>{targetsError}</span>
              <button type="button" onClick={() => void reloadTargets()}>Retry</button>
            </div>
          ) : null}
          {targetsLoading && targets.length === 0 ? (
            <div className="target-browser__loading">
              <span />
              <span />
              <span />
            </div>
          ) : null}
          <div className="target-list">
            {targetGroups.map((group) => (
              <section key={group.kind} className="target-group">
                <header>
                  <strong>{targetKindLabel(group.kind)}</strong>
                  <span>{group.targets.length}</span>
                </header>
                <div className="target-table">
                  {group.targets.map((target) => (
                    <button key={`${target.kind}:${target.ref}`} type="button" className="target-row" onClick={() => void openTarget(target)}>
                      <span className="target-row__kind">{targetKindLabel(target.kind)}</span>
                      <strong>{target.name}</strong>
                      <span className={target.scopeMode === 'storewide' ? 'target-row__scope target-row__scope--storewide' : 'target-row__scope'}>
                        {target.scopeMode === 'storewide' ? 'Storewide field' : 'Channel scoped'}
                      </span>
                      <span className="target-row__status">{target.status}</span>
                      <span>{target.previewUrl ?? 'No preview'}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {visibleTargets.length === 0 ? <p className="target-grid__empty">No BigCommerce targets match the current filters.</p> : null}
          </div>
        </section>
      ) : null}
      {shellView === 'billing' && planUsage ? (
        <BillingPanel
          catalog={billingCatalog}
          onChangePlan={(tier) => void changePlan(tier).catch((error) => setMessage(error instanceof Error ? error.message : String(error)))}
          plan={planUsage}
        />
      ) : null}
      {shellView === 'settings' ? (
        <SettingsPanel
          channels={channels}
          onRefreshReadiness={() => void refreshReadiness().catch((error) => setMessage(error instanceof Error ? error.message : String(error)))}
          settings={settings}
          readiness={readiness}
          onSave={(nextSettings) => void saveSettings(nextSettings).catch((error) => setMessage(error instanceof Error ? error.message : String(error)))}
        />
      ) : null}
    </main>
  );
}

function PlanUsageStrip({ plan }: { plan: PlanUsageSummary }) {
  return (
    <section className="plan-usage-strip" aria-label="Plan usage">
      <strong>{plan.tier}</strong>
      <span>Media {formatBytes(plan.media.currentBytes)} / {formatBytes(plan.media.limitBytes)}</span>
      <span>Revisions {plan.revisions.limit}</span>
      {plan.targets.map((target) => (
        <span key={target.kind}>
          {target.kind.replace('_', ' ')} {quotaLabel(target.currentCount, target.limit)}
        </span>
      ))}
    </section>
  );
}

function BillingPanel({
  catalog,
  onChangePlan,
  plan,
}: {
  catalog: BillingCatalog | null;
  onChangePlan: (tier: string) => void;
  plan: PlanUsageSummary;
}) {
  return (
    <section className="shell-panel">
      <header>
        <strong>Plan Usage</strong>
        <span>{plan.tier}</span>
      </header>
      <div className="usage-table">
        {plan.targets.map((target) => (
          <div key={target.kind}>
            <span>{target.kind.replace('_', ' ')}</span>
            <strong>{quotaLabel(target.currentCount, target.limit)}</strong>
          </div>
        ))}
        <div>
          <span>Media</span>
          <strong>{formatBytes(plan.media.currentBytes)} / {formatBytes(plan.media.limitBytes)}</strong>
        </div>
        <div>
          <span>Revision history</span>
          <strong>{plan.revisions.limit}</strong>
        </div>
      </div>
      {catalog ? (
        <div className="billing-plans">
          {catalog.plans.map((candidate) => (
            <div key={candidate.tier} className="billing-plan">
              <div>
                <strong>{candidate.label}</strong>
                <span>{candidate.monthlyCents === 0 ? 'Free' : `$${(candidate.monthlyCents / 100).toFixed(0)}/mo`}</span>
              </div>
              <p>{candidate.description}</p>
              <button
                type="button"
                disabled={candidate.tier === catalog.currentPlan.tier || candidate.tier === 'free'}
                onClick={() => onChangePlan(candidate.tier)}
              >
                {candidate.tier === catalog.currentPlan.tier ? 'Current Plan' : 'Select Plan'}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function SettingsPanel({
  channels,
  onRefreshReadiness,
  onSave,
  readiness,
  settings,
}: {
  channels: Channel[];
  onRefreshReadiness: () => void;
  onSave: (settings: CanvasAppSettings) => void;
  readiness: LiveReadinessReport | null;
  settings: CanvasAppSettings;
}) {
  const [draft, setDraft] = useState(settings);
  const [fontFamily, setFontFamily] = useState('');
  const [fontStylesheetUrl, setFontStylesheetUrl] = useState('');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  return (
    <section className="shell-panel">
      <header>
        <strong>Settings</strong>
      </header>
      <label>
        <span>Theme</span>
        <select value={draft.themeMode} onChange={(event) => setDraft((current) => ({ ...current, themeMode: event.target.value as ThemeMode }))}>
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      <label>
        <span>Default channel</span>
        <select
          value={draft.defaultChannelId ?? ''}
          onChange={(event) => setDraft((current) => ({
            ...current,
            defaultChannelId: event.target.value ? Number(event.target.value) : null,
          }))}
        >
          <option value="">First available channel</option>
          {channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}
        </select>
      </label>
      <section className="settings-fonts">
        <header>
          <div>
            <strong>Brand Fonts</strong>
            <span>Add Google Fonts CSS links or merchant-hosted stylesheet URLs. Canvas stores links only.</span>
          </div>
        </header>
        <div className="settings-fonts__form">
          <label>
            <span>Font family</span>
            <input value={fontFamily} onChange={(event) => setFontFamily(event.target.value)} placeholder="Montserrat" />
          </label>
          <label>
            <span>Stylesheet URL</span>
            <input value={fontStylesheetUrl} onChange={(event) => setFontStylesheetUrl(event.target.value)} placeholder="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;700&display=swap" />
          </label>
          <button
            type="button"
            onClick={() => {
              const family = fontFamily.trim();
              const stylesheetUrl = fontStylesheetUrl.trim();
              if (!family || !stylesheetUrl) return;
              setDraft((current) => ({
                ...current,
                fonts: [...current.fonts.filter((font) => font.family !== family || font.stylesheetUrl !== stylesheetUrl), { family, stylesheetUrl }],
              }));
              setFontFamily('');
              setFontStylesheetUrl('');
            }}
          >
            Add Font
          </button>
        </div>
        {draft.fonts.length === 0 ? <p>No brand fonts configured.</p> : (
          <div className="settings-fonts__list">
            {draft.fonts.map((font) => (
              <div key={`${font.family}:${font.stylesheetUrl}`}>
                <strong>{font.family}</strong>
                <span>{font.stylesheetUrl}</span>
                <button
                  type="button"
                  onClick={() => setDraft((current) => ({
                    ...current,
                    fonts: current.fonts.filter((item) => item.family !== font.family || item.stylesheetUrl !== font.stylesheetUrl),
                  }))}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
      <button type="button" onClick={() => onSave(draft)}>Save Settings</button>
      <section className="readiness-panel">
        <header>
          <div>
            <strong>BigCommerce Readiness</strong>
            <span>{readiness ? `${readiness.mode} mode` : 'Not loaded'}</span>
          </div>
          <button type="button" onClick={onRefreshReadiness}>Refresh Checks</button>
        </header>
        {readiness ? (
          <>
            <div className={readiness.readyForBigCommerceSmoke ? 'readiness-panel__summary readiness-panel__summary--ready' : 'readiness-panel__summary'}>
              {readiness.readyForBigCommerceSmoke ? 'Ready for BigCommerce smoke testing.' : 'Not ready for full BigCommerce smoke testing.'}
            </div>
            <div className="readiness-panel__checks">
              {readiness.checks.map((check) => (
                <div key={check.key} className={check.ok ? 'readiness-check readiness-check--ok' : 'readiness-check'}>
                  <span>{check.ok ? 'Pass' : 'Fix'}</span>
                  <strong>{check.label}</strong>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p>Readiness checks load from the server diagnostics endpoint.</p>
        )}
      </section>
    </section>
  );
}

/**
 * Exposes the live GrapesJS editor only for local browser tests. Playwright can
 * then select components deterministically without depending on iframe click
 * coordinates, while production embedded hosts never receive the test hook.
 */
function exposeEditorForLocalE2e(editor: unknown) {
  if (!isLocalBrowserHost()) return;
  (window as Window & { __canvasV2Editor?: unknown }).__canvasV2Editor = editor;
}

/** Removes the local test hook when leaving the editor view. */
function clearLocalE2eEditor() {
  if (!isLocalBrowserHost()) return;
  delete (window as Window & { __canvasV2Editor?: unknown }).__canvasV2Editor;
}

/** Identifies browser hosts used by local Playwright and manual dev testing. */
function isLocalBrowserHost(): boolean {
  return typeof window !== 'undefined' && ['127.0.0.1', 'localhost'].includes(window.location.hostname);
}

/** Escapes media fields before placing them into browser drag payload HTML. */
function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function PanelText({
  actionLabel,
  isBusy = false,
  onAction,
  text,
  title,
  tone = 'neutral',
}: {
  actionLabel?: string;
  isBusy?: boolean;
  onAction?: () => void;
  text: string;
  title: string;
  tone?: 'error' | 'neutral';
}) {
  return (
    <div className={[tone === 'error' ? 'panel-text--error' : null, isBusy ? 'panel-text--busy' : null, 'panel-text'].filter(Boolean).join(' ')}>
      <span className="panel-text__marker" aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
        {onAction && actionLabel ? <button type="button" onClick={onAction} disabled={isBusy}>{actionLabel}</button> : null}
      </div>
    </div>
  );
}

/** Renders copy-on-insert reusable blocks owned by the current store. */
function MyBlocksPanel({
  blocks,
  error,
  isLoading,
  onDelete,
  onInsert,
  onRetry,
}: {
  blocks: CustomBlockSummary[];
  error: string | null;
  isLoading: boolean;
  onDelete: (block: CustomBlockSummary) => void;
  onInsert: (block: CustomBlockSummary) => void;
  onRetry: () => void;
}) {
  if (isLoading && blocks.length === 0) {
    return <PanelText isBusy title="Loading My Blocks" text="Fetching saved reusable blocks for this store." />;
  }

  if (error && blocks.length === 0) {
    return <PanelText actionLabel="Retry" onAction={onRetry} title="Could not load My Blocks" text={error} tone="error" />;
  }

  if (blocks.length === 0) {
    return <PanelText title="My Blocks" text="Saved blocks will appear here after selecting an element and using Save Reusable. Inserted blocks are copied into the current target." />;
  }

  return (
    <div className="my-blocks-panel">
      <header className="rail-panel-header">
        <div>
          <strong>My Blocks</strong>
          <span>{blocks.length} reusable block{blocks.length === 1 ? '' : 's'}</span>
        </div>
      </header>
      {error ? <PanelText actionLabel="Retry" onAction={onRetry} title="My Blocks need refresh" text={error} tone="error" /> : null}
      <p>Saved blocks are copied into the target when inserted. Editing one saved block does not update pages where it was already used.</p>
      <div className="my-blocks-panel__list">
        {blocks.map((block) => (
          <div key={block.id} className="my-blocks-panel__item" title={block.r2Key}>
            {block.thumbnail ? <img src={block.thumbnail} alt="" /> : <span />}
            <em>{block.name}</em>
            <div className="my-blocks-panel__actions">
              <button type="button" onClick={() => onInsert(block)}>Insert</button>
              <button type="button" onClick={() => onDelete(block)}>Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function HistoryPanel({
  error,
  isLoading,
  onPreview,
  onRestore,
  onRetry,
  revisions,
}: {
  error: string | null;
  isLoading: boolean;
  onPreview: (revision: RevisionSummary) => Promise<RevisionDetail>;
  onRestore: (revision: RevisionSummary) => Promise<void>;
  onRetry: () => void;
  revisions: RevisionSummary[];
}) {
  const [applyingRevision, setApplyingRevision] = useState<number | null>(null);
  const [preview, setPreview] = useState<RevisionDetail | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  if (isLoading && revisions.length === 0) {
    return <PanelText isBusy title="Loading History" text="Fetching published revisions for this target." />;
  }

  if (error && revisions.length === 0) {
    return <PanelText actionLabel="Retry" onAction={onRetry} title="Could not load History" text={error} tone="error" />;
  }

  if (revisions.length === 0) {
    return <PanelText title="History" text="Published revisions will appear here after the first Save & Publish." />;
  }

  return (
    <div className="history-panel">
      <header className="rail-panel-header">
        <div>
          <strong>History</strong>
          <span>{revisions.length} published revision{revisions.length === 1 ? '' : 's'}</span>
        </div>
      </header>
      {isLoading ? <PanelText isBusy title="Refreshing History" text="Updating the published revision list." /> : null}
      {error ? <PanelText actionLabel="Retry" onAction={onRetry} title="History needs refresh" text={error} tone="error" /> : null}
      <div className="history-panel__list">
        {revisions.map((revision) => (
          <button
            key={revision.r2Key}
            type="button"
            className={preview?.revision === revision.revision ? 'history-panel__item history-panel__item--selected' : 'history-panel__item'}
            title={revision.r2Key}
            onClick={() => {
              setPreviewLoading(true);
              setPreviewError(null);
              onPreview(revision)
                .then(setPreview)
                .catch((previewLoadError) => setPreviewError(previewLoadError instanceof Error ? previewLoadError.message : String(previewLoadError)))
                .finally(() => setPreviewLoading(false));
            }}
          >
            <span>Revision {revision.revision}</span>
            <time>{new Date(revision.publishedAt).toLocaleString()}</time>
            <small><Eye size={12} /> Preview</small>
          </button>
        ))}
      </div>
      {previewLoading ? <PanelText isBusy title="Loading Preview" text="Fetching the selected revision without changing the current draft." /> : null}
      {previewError ? <PanelText title="Could not preview revision" text={previewError} tone="error" /> : null}
      {preview ? (
        <section className="history-panel__preview" aria-label={`Revision ${preview.revision} preview`}>
          <header>
            <div>
              <strong>Revision {preview.revision} Preview</strong>
              <span>{new Date(preview.publishedAt).toLocaleString()}</span>
            </div>
            <button
              type="button"
              disabled={applyingRevision === preview.revision}
              onClick={() => {
                setApplyingRevision(preview.revision);
                onRestore(preview)
                  .catch((restoreError) => setPreviewError(restoreError instanceof Error ? restoreError.message : String(restoreError)))
                  .finally(() => setApplyingRevision(null));
              }}
            >
              {applyingRevision === preview.revision ? 'Applying...' : 'Apply Version'}
            </button>
          </header>
          <iframe title={`Revision ${preview.revision} preview`} srcDoc={buildRevisionPreviewSrcDoc(preview)} />
        </section>
      ) : null}
    </div>
  );
}

interface TargetSettingsDraft {
  metaDescription: string;
  metaTitle: string;
  pageTitle: string;
  path: string;
  searchVisible: boolean;
  visible: boolean;
}

function TargetSettingsPanel({
  channel,
  draft,
  editableFields,
  onSave,
  target,
}: {
  channel: Channel | null;
  draft: TargetSettingsDraft;
  editableFields: Array<keyof TargetSettingsDraft>;
  onSave: (draft: TargetSettingsDraft) => void;
  target: TargetSummary;
}) {
  const [localDraft, setLocalDraft] = useState(draft);
  const canEdit = (field: keyof TargetSettingsDraft) => editableFields.length === 0 || editableFields.includes(field);

  useEffect(() => {
    setLocalDraft(draft);
  }, [draft]);

  return (
    <section className="target-settings-panel">
      <header className="rail-panel-header">
        <div>
          <strong>Target Settings</strong>
          <span>{targetKindLabel(target.kind)} / {target.ref}</span>
        </div>
      </header>
      <div className="target-settings-panel__summary">
        <span>{channel?.name ?? `Channel ${target.channelId}`}</span>
        <span>{target.scopeMode === 'storewide' ? 'Storewide field' : 'Channel field'}</span>
        <span>{target.status}</span>
      </div>
      {target.scopeMode === 'storewide' ? (
        <div className="target-settings-panel__notice">
          This BigCommerce target publishes to a storewide field. Canvas still counts it against the selected channel quota.
        </div>
      ) : null}
      <label>
        <span>Page title</span>
        <input disabled={!canEdit('pageTitle')} value={localDraft.pageTitle} onChange={(event) => setLocalDraft((current) => ({ ...current, pageTitle: event.target.value }))} />
      </label>
      <label>
        <span>Meta title</span>
        <input disabled={!canEdit('metaTitle')} value={localDraft.metaTitle} onChange={(event) => setLocalDraft((current) => ({ ...current, metaTitle: event.target.value }))} />
      </label>
      <label>
        <span>Meta description</span>
        <textarea disabled={!canEdit('metaDescription')} value={localDraft.metaDescription} onChange={(event) => setLocalDraft((current) => ({ ...current, metaDescription: event.target.value }))} rows={4} />
      </label>
      <label>
        <span>Preview path</span>
        <input disabled={!canEdit('path')} value={localDraft.path} onChange={(event) => setLocalDraft((current) => ({ ...current, path: event.target.value }))} />
      </label>
      <div className="target-settings-panel__checks">
        <label>
          <input type="checkbox" disabled={!canEdit('visible')} checked={localDraft.visible} onChange={(event) => setLocalDraft((current) => ({ ...current, visible: event.target.checked }))} />
          <span>Visible in BigCommerce</span>
        </label>
        <label>
          <input type="checkbox" disabled={!canEdit('searchVisible')} checked={localDraft.searchVisible} onChange={(event) => setLocalDraft((current) => ({ ...current, searchVisible: event.target.checked }))} />
          <span>Allow search engines</span>
        </label>
      </div>
      <button type="button" onClick={() => onSave(localDraft)}>Save Settings</button>
      <p>Fields are saved through the target adapter. Disabled fields are not supported by the current BigCommerce target type.</p>
    </section>
  );
}

function MediaPanel({
  assets,
  assetActions,
  error,
  isLoading,
  isUploading,
  onDelete,
  onEdit,
  onInsert,
  onRetry,
  onUpload,
  replacingImage,
}: {
  assets: MediaAsset[];
  assetActions: Record<string, 'deleting' | 'editing'>;
  error: string | null;
  isLoading: boolean;
  isUploading: boolean;
  onDelete: (asset: MediaAsset) => void;
  onEdit: (asset: MediaAsset, mode: CanvasImageEditMode) => void;
  onInsert: (asset: MediaAsset) => void;
  onRetry: () => void;
  onUpload: (file: File) => void;
  replacingImage: boolean;
}) {
  function startMediaDrag(event: React.DragEvent<HTMLElement>, asset: MediaAsset) {
    if (!asset.publicUrl) return;
    const html = `<img src="${escapeHtmlAttribute(asset.publicUrl)}" alt="${escapeHtmlAttribute(asset.filename)}">`;
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('text/html', html);
    event.dataTransfer.setData('text/uri-list', asset.publicUrl);
    event.dataTransfer.setData('text/plain', asset.publicUrl);
  }

  return (
    <div className="media-panel">
      <header className="rail-panel-header">
        <div>
          <strong>Media</strong>
          <span>{assets.length} asset{assets.length === 1 ? '' : 's'}</span>
        </div>
      </header>
      <div className={replacingImage ? 'media-panel__context media-panel__context--active' : 'media-panel__context'}>
        <strong>{replacingImage ? 'Replace mode' : 'Insert mode'}</strong>
        <span>{replacingImage ? 'Choose an asset to replace the selected image.' : 'Choose an asset to insert it into the selected element or canvas.'}</span>
      </div>
      {isLoading && assets.length === 0 ? <PanelText isBusy title="Loading Media" text="Fetching uploaded media assets for this store." /> : null}
      {error && assets.length === 0 ? <PanelText actionLabel="Retry" onAction={onRetry} title="Could not load Media" text={error} tone="error" /> : null}
      <label className={isUploading ? 'media-panel__upload media-panel__upload--busy' : 'media-panel__upload'}>
        <input
          type="file"
          accept="image/avif,image/gif,image/jpeg,image/png,image/svg+xml,image/webp"
          disabled={isUploading}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) onUpload(file);
            event.currentTarget.value = '';
          }}
        />
        <UploadCloud size={15} />
        <span>{isUploading ? 'Uploading...' : 'Upload Image'}</span>
      </label>
      {isUploading ? (
        <div className="media-panel__busy" role="status">
          <span />
          <div>
            <strong>Preparing media</strong>
            <em>Uploading and registering the asset.</em>
          </div>
        </div>
      ) : null}
      {error && assets.length > 0 ? <PanelText actionLabel="Retry" onAction={onRetry} title="Media needs refresh" text={error} tone="error" /> : null}
      {!isLoading && !error && assets.length === 0 ? <PanelText title="No media yet." text="Uploaded images will appear here for insertion or replacement." /> : null}
      {assets.length > 0 ? (
        <div className="media-panel__list">
          {assets.map((asset) => {
            const action = assetActions[asset.id];
            const actionLabel = action === 'editing' ? 'editing' : action === 'deleting' ? 'deleting' : null;
            return (
              <div
                key={asset.id}
                className={action ? 'media-panel__item media-panel__item--busy' : 'media-panel__item'}
                draggable={Boolean(asset.publicUrl) && !action}
                onDragStart={(event) => startMediaDrag(event, asset)}
                title={asset.key}
              >
                <div className="media-panel__preview">
                  {asset.publicUrl ? <img src={asset.publicUrl} alt="" /> : <span>{asset.filename.slice(0, 1).toUpperCase()}</span>}
                  <em>{actionLabel ?? asset.status}</em>
                </div>
                <div>
                  <em>{asset.filename}</em>
                  <small><span>{asset.contentType.replace('image/', '').toUpperCase()}</span><span>{Math.ceil(asset.size / 1024)} KB</span></small>
                </div>
                <div className="media-panel__actions">
                  <button className="media-panel__primary" type="button" onClick={() => onInsert(asset)} disabled={!asset.publicUrl || Boolean(action)}>
                    <ImagePlus size={13} />
                    <span>{replacingImage ? 'Replace' : 'Use'}</span>
                  </button>
                  {canEditMediaAsset(asset) ? (
                    <>
                      <button className="media-panel__secondary" type="button" disabled={Boolean(action)} onClick={() => onEdit(asset, 'resize-1200')}><Maximize2 size={13} /><span>1200w</span></button>
                      <button className="media-panel__secondary" type="button" disabled={Boolean(action)} onClick={() => onEdit(asset, 'square')}><Square size={13} /><span>Square</span></button>
                    </>
                  ) : null}
                  <button className="media-panel__danger" type="button" disabled={Boolean(action)} onClick={() => onDelete(asset)}>
                    <Trash2 size={13} />
                    <span>{action === 'deleting' ? 'Deleting' : 'Delete'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
