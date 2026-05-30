/**
 * @module client/components/editor/EditorPage
 * Full editor view for a single BC content page.
 *
 * Layout:
 *   ┌─────────────────────────────────────────────────────┐
 *   │  Toolbar (save, device toggle, undo/redo, back)      │
 *   ├──────────────┬──────────────────────────┬────────────┤
 *   │ BlockPanel   │  GrapesJS editor canvas  │ StylePanel │
 *   │  (left)      │                          │  (right)   │
 *   └──────────────┴──────────────────────────┴────────────┘
 *
 * On mount:
 *   1. Fetches plan tier from /api/plan.
 *   2. Fetches store settings from /api/settings (brand CSS for preview).
 *   3. Calls GET /api/projects/:pageId to load the project.
 *      - No marker → empty editor.
 *      - Conflict → show ConflictBanner.
 *      - Checksum OK → fetch project JSON from R2 presigned URL → load GrapesJS.
 *
 * On save (Save & Publish button):
 *   1. Calls editor.getProjectData(), getHtml(), getCss().
 *   2. POSTs to /api/projects/:pageId with the compiled output.
 *   3. Server sanitizes, writes R2, and PUTs to BC page body.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Component, Editor as GrapesEditor } from 'grapesjs';
import { toast } from 'sonner';
import { Editor, type EditorRef } from './Editor';
import { Toolbar } from './Toolbar';
import { ConflictBanner } from './ConflictBanner';
import { MediaLibrary } from './MediaLibrary';
import { RightSidebar } from './RightSidebar';
import { EditorDrawer } from './EditorDrawer';
import { SaveBlockModal } from './SaveBlockModal';
import { ShortcutHelpModal } from './ShortcutHelpModal';
import { CommandPalette } from './CommandPalette';
import { FocalPointPicker } from './FocalPointPicker';
import { DeviceModeLabel } from './DeviceModeLabel';
import { DraftRecoveryModal } from './DraftRecoveryModal';
import { PublishChecklistModal } from './PublishChecklistModal';
import { useConfirmDialog } from './ConfirmDialog';
import { EditorRail, type RailPanel } from './EditorRail';
import {
    analyzePageQuality,
    toQualityReportSnapshot,
    type QualityIssue,
    type QualityReport,
    type QualityReportSnapshot,
} from './page-quality';
import { buildDesignTokenCss, normalizeDesignTokens, type CanvasDesignTokens } from '@/lib/design-tokens';
import { SETTINGS_CHANNEL } from '../SettingsPage';

interface EditorPageProps {
    pageId: number;
    channelId: number;
}

interface ProjectLoadResult {
    noMarker?: boolean;
    conflict?: boolean;
    projectId?: string;
    revision?: number;
    checksum?: string;
    projectJsonUrl?: string;
    lastPublishedAt?: string | null;
    productDataStaleAt?: string | null;
    latestQualityReportJson?: QualityReportSnapshot | null;
    managedSection?: string;
    publishedHtml?: string;
    publishedCss?: string;
    pageBody?: string;
    pageBodyChecksum?: string;
    loadedNoMarker?: boolean;
    draft?: DraftInfo | null;
}

interface DraftInfo {
    savedAt: string;
    size: number;
    projectJsonUrl?: string;
    isNewerThanPublished?: boolean;
}

interface PlanInfo {
    tier: string;
    billingStatus: string;
}

interface StoreSettings {
    brandColor: string | null;
    brandFont: string | null;
    customCss: string | null;
    designTokens: CanvasDesignTokens | null;
    logoUrl: string | null;
    storefrontUrl: string | null;
}

interface PublishPreview {
    html: string;
    css: string;
}

interface SaveProjectResult {
    projectId: string;
    revision: number;
    checksum: string;
    draftCleanupError?: string | null;
}

interface PublishExpectation {
    checksum?: string;
    pageBodyChecksum?: string;
    projectId?: string;
    revision?: number;
    loadedNoMarker?: boolean;
}

const UNSAVED_CHANGES_MESSAGE = 'You have unpublished changes. Leave the editor anyway?';
const DRAFT_DISMISS_PREFIX = 'canvas:draft-dismissed';
const ENABLE_DRAFT_RECOVERY_PROMPT = false;

/** Removes presigned query params before writing R2 URLs to browser logs. */
function redactUrl(url: string): string {
    try {
        const parsed = new URL(url);
        return `${parsed.origin}${parsed.pathname}`;
    } catch {
        return '[invalid-url]';
    }
}

/** Returns a compact summary of GrapesJS project JSON for load diagnostics. */
function summarizeProjectData(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object') return { type: typeof value };
    const record = value as Record<string, unknown>;
    const pages = Array.isArray(record.pages) ? record.pages : [];
    const styles = Array.isArray(record.styles) ? record.styles : [];
    const assets = Array.isArray(record.assets) ? record.assets : [];
    return {
        keys: Object.keys(record),
        pages: pages.length,
        styles: styles.length,
        assets: assets.length,
        jsonLength: JSON.stringify(value).length,
    };
}

/**
 * Normalizes project JSON loaded from R2 before handing it to GrapesJS.
 * Published revisions are stored as raw GrapesJS project data, while private
 * drafts are wrapped with `{ projectData, savedAt }` metadata. Passing the
 * wrapper to GrapesJS looks like a valid object but loads an empty canvas.
 */
function normalizeR2ProjectPayload(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('Canvas project JSON is not an object');
    }
    const record = value as Record<string, unknown>;
    const nested = record.projectData;
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
        return nested as Record<string, unknown>;
    }
    return record;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, init);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

/** Builds a minimal brand CSS string to inject into the GrapesJS preview iframe. */
function buildBrandCss(settings: StoreSettings): string {
    const tokens = normalizeDesignTokens(
        settings.designTokens,
        settings.brandColor,
        settings.brandFont,
    );
    const parts: string[] = [buildDesignTokenCss(tokens)];
    if (settings.customCss) parts.push(settings.customCss);
    return parts.join('\n');
}

export function EditorPage({ pageId, channelId }: EditorPageProps) {
    const editorRef = useRef<EditorRef | null>(null);
    const [grapesEditor, setGrapesEditor] = useState<GrapesEditor | null>(null);
    const [selectedComponent, setSelectedComponent] = useState<Component | null>(null);
    const { confirm, dialog: confirmDialog } = useConfirmDialog();

    const [plan, setPlan] = useState<PlanInfo | null>(null);
    const [settings, setSettings] = useState<StoreSettings | null>(null);
    const [loadResult, setLoadResult] = useState<ProjectLoadResult | null>(null);
    const [pageName, setPageName] = useState('');
    const [pageUrl, setPageUrl] = useState('');

    const [isSaving, setIsSaving] = useState(false);
    const [isDirty, setIsDirty] = useState(false);
    const [lastSaved, setLastSaved] = useState<Date | null>(null);
    const [revisionRefreshKey, setRevisionRefreshKey] = useState(0);
    const [lastAutosavedAt, setLastAutosavedAt] = useState<Date | null>(null);
    const [isAutosaving, setIsAutosaving] = useState(false);
    const [isSavingDraft, setIsSavingDraft] = useState(false);
    const [draftInfo, setDraftInfo] = useState<DraftInfo | null>(null);
    const [showDraftPrompt, setShowDraftPrompt] = useState(false);
    const [isDraftRestoring, setIsDraftRestoring] = useState(false);
    const [isDraftDiscarding, setIsDraftDiscarding] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isConflictLoading, setIsConflictLoading] = useState(false);
    const [hasCatalogBlocks, setHasCatalogBlocks] = useState(false);
    // True while the editor is still fetching plan/settings/project data.
    // Cleared once project JSON has been loaded into GrapesJS, or when we know
    // there is nothing to load (conflict, noMarker, new page).
    const [isEditorLoading, setIsEditorLoading] = useState(true);
    const [showSaveBlock, setShowSaveBlock] = useState(false);
    const [qualityReport, setQualityReport] = useState<QualityReport | null>(null);
    const [publishPreview, setPublishPreview] = useState<PublishPreview | null>(null);
    const [pendingSaveNote, setPendingSaveNote] = useState<string | undefined>(undefined);
    // Incremented when a custom block is saved — triggers BlockPanel to re-fetch.
    const [customBlockVersion, setCustomBlockVersion] = useState(0);
    const [showMediaLibrary, setShowMediaLibrary] = useState(false);
    const [showShortcutHelp, setShowShortcutHelp] = useState(false);
    const [showCommandPalette, setShowCommandPalette] = useState(false);
    const [activeRailPanel, setActiveRailPanel] = useState<RailPanel | null>('blocks');
    const [projectReloadKey, setProjectReloadKey] = useState(0);
    // Callback GrapesJS provides to insert the selected asset URL into the editor.
    const assetSelectCallbackRef = useRef<((url: string) => void) | null>(null);
    const lastAutosaveHashRef = useRef('');
    const autosaveInFlightRef = useRef(false);
    const saveInFlightRef = useRef(false);
    const promptedDraftKeyRef = useRef('');
    const publishExpectationRef = useRef<PublishExpectation>({});

    useEffect(() => {
        publishExpectationRef.current = {
            checksum: loadResult?.checksum,
            pageBodyChecksum: loadResult?.pageBodyChecksum,
            projectId: loadResult?.projectId,
            revision: loadResult?.revision,
            loadedNoMarker: loadResult?.noMarker === true || loadResult?.loadedNoMarker === true,
        };
    }, [loadResult]);

    /** Stable per-draft key used to avoid re-prompting after "Keep published". */
    function getDraftPromptKey(info: DraftInfo): string {
        return `${pageId}:${channelId}:${info.savedAt}`;
    }

    /**
     * Treats the current GrapesJS project as the clean autosave baseline.
     * Programmatic loads can fire GrapesJS change events; comparing against this
     * hash prevents Canvas from recreating a just-dismissed private draft.
     */
    function markCurrentEditorClean() {
        const projectData = editorRef.current?.getProjectData();
        if (!projectData) return;
        lastAutosaveHashRef.current = JSON.stringify(projectData);
        setIsDirty(false);
    }

    // Fetch plan, settings, and page name in parallel on mount.
    useEffect(() => {
        Promise.all([
            apiFetch<PlanInfo>('/api/plan'),
            apiFetch<StoreSettings>('/api/settings'),
            apiFetch<{ name: string; url: string }>(`/api/pages/${pageId}?channelId=${channelId}`),
        ]).then(([p, s, page]) => {
            setPlan(p);
            setSettings(s);
            setPageName(page.name);
            setPageUrl(page.url ?? '');
        }).catch((err) => toast.error(`Failed to load editor: ${(err as Error).message}`, { duration: Infinity }));
    }, [pageId, channelId]);

    // Load the project once plan + settings are ready.
    useEffect(() => {
        if (!plan) return;
        apiFetch<ProjectLoadResult>(
            `/api/projects/${pageId}?channelId=${channelId}`,
        ).then((result) => {
            setLoadResult(result);
            setDraftInfo(result.draft ?? null);
        }).catch((err) => toast.error(`Failed to load page: ${(err as Error).message}`, { duration: Infinity }));
    }, [pageId, channelId, plan, projectReloadKey]);

    // Once GrapesJS is ready, load the storefront-visible page content.
    useEffect(() => {
        if (!grapesEditor || !loadResult) return;

        // No-marker states may still have published BigCommerce page HTML.
        // Import it once so Canvas does not replace existing content with a
        // blank project on the merchant's first edit.
        const draftJsonUrl = loadResult.draft?.isNewerThanPublished
            ? loadResult.draft.projectJsonUrl
            : undefined;
        const projectJsonUrl = draftJsonUrl ?? loadResult.projectJsonUrl;

        if (loadResult.noMarker || !projectJsonUrl) {
            console.info('[Canvas load debug] no R2 project URL; loading page body fallback', {
                noMarker: loadResult.noMarker,
                pageBodyLength: loadResult.pageBody?.length ?? 0,
                pageBodyChecksum: loadResult.pageBodyChecksum,
            });
            if (loadResult.noMarker && loadResult.pageBody?.trim()) {
                editorRef.current?.loadHtml(loadResult.pageBody);
            }
            markCurrentEditorClean();
            setIsEditorLoading(false);
            return;
        }

        console.info('[Canvas load debug] fetching R2 project JSON', {
            pageId,
            channelId,
            projectJsonUrl: redactUrl(projectJsonUrl),
            projectId: loadResult.projectId,
            revision: loadResult.revision,
            source: draftJsonUrl ? 'draft' : 'project',
        });

        fetch(projectJsonUrl)
            .then(async (res) => {
                const text = await res.text();
                console.info('[Canvas load debug] R2 project JSON response', {
                    contentLength: res.headers.get('content-length'),
                    contentType: res.headers.get('content-type'),
                    ok: res.ok,
                    status: res.status,
                    textLength: text.length,
                    textSnippet: text.slice(0, 500),
                });
                if (!res.ok) throw new Error(`R2 project fetch failed with HTTP ${res.status}`);
                return JSON.parse(text) as Record<string, unknown>;
            })
            .then((data) => {
                const projectData = normalizeR2ProjectPayload(data);
                console.info('[Canvas load debug] loading R2 project into GrapesJS', {
                    raw: summarizeProjectData(data),
                    normalized: summarizeProjectData(projectData),
                    unwrappedDraft: projectData !== data,
                });
                editorRef.current?.loadProjectData(projectData);
                const htmlAfterR2Load = editorRef.current?.getHtml() ?? '';
                console.info('[Canvas load debug] GrapesJS state after R2 project load', {
                    htmlLength: htmlAfterR2Load.length,
                    htmlSnippet: htmlAfterR2Load.slice(0, 500),
                    publishedHtmlLength: loadResult.publishedHtml?.length ?? 0,
                    wrapperChildren: grapesEditor.getWrapper()?.components().length ?? 0,
                });
                markCurrentEditorClean();
                if (draftJsonUrl) {
                    setIsDirty(true);
                    setLastAutosavedAt(new Date(loadResult.draft!.savedAt));
                    toast.info('Loaded private draft');
                }
                setIsEditorLoading(false);
            })
            .catch((err) => {
                console.warn('[Canvas load debug] failed to load R2 project JSON', {
                    error: (err as Error).message,
                    hasPublishedFallback: Boolean(loadResult.publishedHtml?.trim()),
                    projectJsonUrl: redactUrl(projectJsonUrl ?? ''),
                });
                if (loadResult.publishedHtml?.trim()) {
                    editorRef.current?.loadHtml(loadResult.publishedHtml, loadResult.publishedCss);
                    markCurrentEditorClean();
                    toast.warning('Loaded the published page because Canvas project data was unavailable.');
                    setIsEditorLoading(false);
                    return;
                }
                toast.error(`Failed to load project data: ${(err as Error).message}`, { duration: Infinity });
                setIsEditorLoading(false);
            });
    }, [grapesEditor, loadResult]);

    // Prompt once per discovered draft after the editor has a stable base state.
    useEffect(() => {
        if (!ENABLE_DRAFT_RECOVERY_PROMPT) return;
        if (!grapesEditor || isEditorLoading || !draftInfo?.isNewerThanPublished) return;
        const promptKey = getDraftPromptKey(draftInfo);
        if (promptedDraftKeyRef.current === promptKey) return;
        if (localStorage.getItem(`${DRAFT_DISMISS_PREFIX}:${promptKey}`) === '1') return;
        promptedDraftKeyRef.current = promptKey;
        setShowDraftPrompt(true);
    }, [grapesEditor, isEditorLoading, draftInfo, pageId, channelId]);

    // Persist unpublished editor state to a mutable private R2 object.
    // The hash avoids rewriting the same GrapesJS JSON on every interval tick.
    useEffect(() => {
        if (!grapesEditor || isEditorLoading) return;

        const intervalId = window.setInterval(() => {
            if (!isDirty || isSaving || isRefreshing || autosaveInFlightRef.current || !editorRef.current) {
                return;
            }

            const projectData = editorRef.current.getProjectData();
            const projectHash = JSON.stringify(projectData);
            if (projectHash === lastAutosaveHashRef.current) return;

            autosaveInFlightRef.current = true;
            setIsAutosaving(true);
            apiFetch<{ savedAt: string }>(`/api/projects/${pageId}/draft`, {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ channelId, projectData }),
            }).then((result) => {
                lastAutosaveHashRef.current = projectHash;
                const savedAt = new Date(result.savedAt);
                setLastAutosavedAt(savedAt);
                setDraftInfo({
                    savedAt: result.savedAt,
                    size: projectHash.length,
                    isNewerThanPublished: true,
                });
            }).catch((err) => {
                toast.error(`Autosave failed: ${(err as Error).message}`, { duration: Infinity });
            }).finally(() => {
                autosaveInFlightRef.current = false;
                setIsAutosaving(false);
            });
        }, 30000);

        return () => window.clearInterval(intervalId);
    }, [grapesEditor, isEditorLoading, isDirty, isSaving, isRefreshing, pageId, channelId]);

    // Listen for settings updates broadcast from the SettingsPage (other tab or window).
    // When the merchant saves brand settings while the editor is open, update the
    // preview CSS without requiring a reload. The BroadcastChannel message carries the
    // full settings object so we can call setSettings directly and let brandCss recompute.
    useEffect(() => {
        let ch: BroadcastChannel | null = null;
        try {
            ch = new BroadcastChannel(SETTINGS_CHANNEL);
            ch.onmessage = (event: MessageEvent<{ type: string; settings: StoreSettings }>) => {
                if (event.data?.type === 'updated') {
                    setSettings(event.data.settings);
                }
            };
        } catch {
            // BroadcastChannel unavailable — no live-reload in very old browsers.
        }
        return () => { ch?.close(); };
    }, []);

    // App-shell shortcut for the command palette. GrapesJS registers the same
    // chord inside the canvas iframe, so Cmd/Ctrl+K works regardless of focus.
    useEffect(() => {
        function onKeyDown(event: KeyboardEvent) {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setShowCommandPalette(true);
            }
        }
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, []);

    // Browser unload prompts are intentionally generic in modern browsers, but
    // registering the handler prevents accidental tab closes while dirty or saving a draft.
    useEffect(() => {
        function onBeforeUnload(event: BeforeUnloadEvent) {
            if (!isDirty && !isAutosaving) return;
            event.preventDefault();
            event.returnValue = '';
        }

        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [isDirty, isAutosaving]);

    // Catalog blocks bake BigCommerce data into static HTML at publish time.
    // Keep toolbar refresh controls hidden until the current project actually contains one.
    useEffect(() => {
        if (!grapesEditor) return;

        function syncCatalogBlocks() {
            const html = grapesEditor!.getHtml();
            setHasCatalogBlocks(/\bdata-ap-(product|product-grid|category-ids|brand-ids|blog-post-ids)\b/.test(html));
        }

        syncCatalogBlocks();
        grapesEditor.on('load component:add component:remove component:update change', syncCatalogBlocks);
        return () => {
            grapesEditor.off('load component:add component:remove component:update change', syncCatalogBlocks);
        };
    }, [grapesEditor]);

    // Selection state is shared by the left Layers drawer and right Styles/Properties
    // panel. Keeping it in EditorPage prevents each panel from installing its own
    // competing GrapesJS selection listeners.
    useEffect(() => {
        if (!grapesEditor) return;

        function onSelect(component: Component) {
            setSelectedComponent(component);
        }

        function onDeselect() {
            // GrapesJS fires deselect before the next select; defer to avoid a
            // flash of empty selection while moving between components.
            Promise.resolve().then(() => {
                setSelectedComponent(grapesEditor!.getSelected() ?? null);
            });
        }

        grapesEditor.on('component:selected', onSelect);
        grapesEditor.on('component:deselected', onDeselect);
        setSelectedComponent(grapesEditor.getSelected() ?? null);

        return () => {
            grapesEditor.off('component:selected', onSelect);
            grapesEditor.off('component:deselected', onDeselect);
        };
    }, [grapesEditor]);

    /** Confirms before an action replaces unpublished editor state or leaves the page. */
    function confirmDiscardUnpublishedChanges(): Promise<boolean> {
        if (!isDirty) return Promise.resolve(true);
        return confirm({
            title: 'Discard unpublished changes?',
            message: UNSAVED_CHANGES_MESSAGE,
            confirmLabel: 'Discard changes',
            cancelLabel: 'Stay here',
            tone: 'danger',
        });
    }

    const handleEditorReady = useCallback((editor: GrapesEditor) => {
        setGrapesEditor(editor);

        // Replace GrapesJS built-in asset manager with our custom MediaLibrary modal.
        // GrapesJS fires 'asset:open' when any component needs an asset (image src, etc).
        // GrapesJS types the event listener as () => void but passes an options
        // object at runtime. Cast to unknown first to satisfy the strict overload.
        editor.on('asset:open', ((...args: unknown[]) => {
            const event = args[0] as { options?: { select?: (url: string) => void } } | undefined;
            assetSelectCallbackRef.current = event?.options?.select ?? null;
            setShowMediaLibrary(true);
        }) as () => void);
    }, []);

    const handleChange = useCallback(() => {
        const projectData = editorRef.current?.getProjectData();
        if (!projectData) {
            setIsDirty(true);
            return;
        }
        setIsDirty(JSON.stringify(projectData) !== lastAutosaveHashRef.current);
    }, []);

    const handleSave = useCallback(async (note?: string, options: { skipChecklist?: boolean } = {}) => {
        if (!editorRef.current || saveInFlightRef.current) return;
        const compiledHtml = editorRef.current.getHtml();
        const compiledCss = editorRef.current.getCss();
        const report = grapesEditor ? analyzePageQuality(grapesEditor) : null;
        if (report && !options.skipChecklist) {
            if (report.issues.length > 0) {
                setPendingSaveNote(note);
                setPublishPreview({ html: compiledHtml, css: compiledCss });
                setQualityReport(report);
                return;
            }
        }
        const qualitySnapshot = report ? toQualityReportSnapshot(report) : undefined;

        // React state does not update synchronously, so a double click or
        // keyboard+button save can otherwise send two requests with the same
        // expected revision and make the second request look like a conflict.
        saveInFlightRef.current = true;
        setIsSaving(true);
        try {
            const projectData = editorRef.current.getProjectData();
            const expected = publishExpectationRef.current;

            const result = await apiFetch<SaveProjectResult>(`/api/projects/${pageId}`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    channelId,
                    projectData,
                    compiledHtml,
                    compiledCss,
                    note,
                    qualityReport: qualitySnapshot,
                    expectedChecksum: expected.checksum,
                    expectedProjectId: expected.projectId,
                    expectedRevision: expected.revision,
                    loadedNoMarker: expected.loadedNoMarker,
                    expectedPageBodyChecksum: expected.pageBodyChecksum,
                }),
            });

            publishExpectationRef.current = {
                checksum: result.checksum,
                projectId: result.projectId,
                revision: result.revision,
                loadedNoMarker: false,
            };

            setLoadResult((prev) => ({
                ...(prev ?? {}),
                checksum: result.checksum,
                conflict: false,
                draft: null,
                loadedNoMarker: false,
                noMarker: false,
                pageBodyChecksum: undefined,
                projectJsonUrl: undefined,
                projectId: result.projectId,
                revision: result.revision,
                latestQualityReportJson: qualitySnapshot ?? prev?.latestQualityReportJson,
            }));
            setIsDirty(false);
            setLastSaved(new Date());
            setRevisionRefreshKey((value) => value + 1);
            setLastAutosavedAt(null);
            setDraftInfo(null);
            lastAutosaveHashRef.current = JSON.stringify(projectData);
            toast.success('Page saved and published');
            if (result.draftCleanupError) {
                toast.warning(`Page published, but Canvas could not clear the autosave draft: ${result.draftCleanupError}`);
            }
        } catch (err) {
            toast.error(`Save failed: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            saveInFlightRef.current = false;
            setIsSaving(false);
        }
    }, [pageId, channelId, loadResult, grapesEditor]);

    /** Selects the component linked to a checklist issue and closes the modal. */
    function handleQualityIssueSelect(issue: QualityIssue) {
        if (!grapesEditor || !issue.component) return;
        grapesEditor.select(issue.component);
        const element = (issue.component as { view?: { el?: Element } }).view?.el;
        element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setQualityReport(null);
    }

    function handlePreview() {
        const base = settings?.storefrontUrl;
        if (base && pageUrl) {
            // Open the live storefront page in a new tab. The published output is visible
            // immediately since Canvas PUTs directly to the BC page body on each save.
            window.open(`${base.replace(/\/$/, '')}${pageUrl}`, '_blank', 'noopener,noreferrer');
        } else {
            toast.info('Preview is not yet available — your store domain is still loading. Try again in a moment.');
        }
    }

    async function handleBack() {
        if (!await confirmDiscardUnpublishedChanges()) return;
        window.location.href = '/';
    }

    async function handleReloadPage() {
        if (!await confirmDiscardUnpublishedChanges()) return;
        setIsEditorLoading(true);
        setLoadResult(null);
        setDraftInfo(null);
        setLastAutosavedAt(null);
        promptedDraftKeyRef.current = '';
        setProjectReloadKey((value) => value + 1);
    }

    async function savePrivateDraft(): Promise<void> {
        if (!editorRef.current) return;
        const projectData = editorRef.current.getProjectData();
        const projectHash = JSON.stringify(projectData);
        const result = await apiFetch<{ savedAt: string }>(`/api/projects/${pageId}/draft`, {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ channelId, projectData }),
        });
        lastAutosaveHashRef.current = projectHash;
        setLastAutosavedAt(new Date(result.savedAt));
        setDraftInfo({
            savedAt: result.savedAt,
            size: projectHash.length,
            isNewerThanPublished: true,
        });
    }

    async function handleSavePrivateDraft() {
        setIsSavingDraft(true);
        try {
            await savePrivateDraft();
            setQualityReport(null);
            setPublishPreview(null);
            setPendingSaveNote(undefined);
            toast.success('Draft saved privately');
        } catch (err) {
            toast.error(`Draft save failed: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setIsSavingDraft(false);
        }
    }

    async function handleConflictRestore() {
        if (!loadResult?.projectId || !loadResult.revision) return;
        if (!await confirmDiscardUnpublishedChanges()) return;
        setIsConflictLoading(true);
        try {
            const result = await apiFetch<{ projectJsonUrl: string }>(
                `/api/projects/${pageId}/revisions/${loadResult.revision}/restore`,
                {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ channelId }),
                },
            );
            const data = await fetch(result.projectJsonUrl).then((r) => r.json());
            editorRef.current?.loadProjectData(data as Record<string, unknown>);
            setLoadResult((prev) => prev ? { ...prev, conflict: false } : null);
            toast.success('Restored last Canvas version');
        } catch (err) {
            toast.error(`Restore failed: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setIsConflictLoading(false);
        }
    }

    function handleConflictOverwrite() {
        // Dismiss the conflict banner — the editor is already loaded with the Canvas project.
        // On next save, the Canvas marker will replace the external edit.
        setLoadResult((prev) => prev ? { ...prev, conflict: false } : null);
        toast.info('External changes will be overwritten on next save.');
    }

    /**
     * Re-runs the save flow without requiring editor changes — forces a re-fetch
     * of BC product data baked into product blocks and re-publishes the page.
     * After success, updates lastPublishedAt in loadResult so the toolbar reflects the new sync time.
     */
    const handleRefresh = useCallback(async () => {
        if (!editorRef.current || isRefreshing || isSaving) return;
        setIsRefreshing(true);
        try {
            const projectData = editorRef.current.getProjectData();
            const compiledHtml = editorRef.current.getHtml();
            const compiledCss = editorRef.current.getCss();
            const expected = publishExpectationRef.current;
            const qualitySnapshot = grapesEditor
                ? toQualityReportSnapshot(analyzePageQuality(grapesEditor))
                : undefined;

            const result = await apiFetch<SaveProjectResult>(`/api/projects/${pageId}`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    channelId,
                    projectData,
                    compiledHtml,
                    compiledCss,
                    qualityReport: qualitySnapshot,
                    expectedChecksum: expected.checksum,
                    expectedProjectId: expected.projectId,
                    expectedRevision: expected.revision,
                    loadedNoMarker: expected.loadedNoMarker,
                    expectedPageBodyChecksum: expected.pageBodyChecksum,
                }),
            });

            const now = new Date().toISOString();
            publishExpectationRef.current = {
                checksum: result.checksum,
                projectId: result.projectId,
                revision: result.revision,
                loadedNoMarker: false,
            };
            setLoadResult((prev) => prev ? {
                ...prev,
                checksum: result.checksum,
                draft: null,
                lastPublishedAt: now,
                loadedNoMarker: false,
                noMarker: false,
                pageBodyChecksum: undefined,
                productDataStaleAt: null,
                projectJsonUrl: undefined,
                projectId: result.projectId,
                revision: result.revision,
                latestQualityReportJson: qualitySnapshot ?? prev.latestQualityReportJson,
            } : null);
            setLastSaved(new Date());
            setRevisionRefreshKey((value) => value + 1);
            setLastAutosavedAt(null);
            setDraftInfo(null);
            setIsDirty(false);
            lastAutosaveHashRef.current = JSON.stringify(projectData);
            toast.success('Product data refreshed and page re-published');
            if (result.draftCleanupError) {
                toast.warning(`Page re-published, but Canvas could not clear the autosave draft: ${result.draftCleanupError}`);
            }
        } catch (err) {
            toast.error(`Refresh failed: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setIsRefreshing(false);
        }
    }, [pageId, channelId, isRefreshing, isSaving, loadResult, grapesEditor]);

    async function handleRevisionRestore(projectJsonUrl: string, _revision: number) {
        if (!await confirmDiscardUnpublishedChanges()) return;
        try {
            const data = await fetch(projectJsonUrl).then((r) => r.json());
            editorRef.current?.loadProjectData(data as Record<string, unknown>);
            // Mark dirty so the merchant must save to commit the restored state.
            setIsDirty(true);
            lastAutosaveHashRef.current = JSON.stringify(data);
        } catch (err) {
            toast.error(`Failed to load revision: ${(err as Error).message}`, { duration: Infinity });
        }
    }

    /** Inserts one section from a saved revision below the current page content. */
    function handleRevisionSectionInsert(componentJson: unknown, _revision: number, projectData: unknown) {
        if (!grapesEditor) return;
        const revisionStyles = (projectData as { styles?: unknown })?.styles;
        if (Array.isArray(revisionStyles)) {
            const existingProjectData = editorRef.current?.getProjectData() ?? {};
            editorRef.current?.loadProjectData({
                ...existingProjectData,
                styles: [
                    ...((existingProjectData as { styles?: unknown[] }).styles ?? []),
                    ...revisionStyles,
                ],
            });
        }
        const cloned = typeof structuredClone === 'function'
            ? structuredClone(componentJson)
            : JSON.parse(JSON.stringify(componentJson));
        const inserted = grapesEditor.addComponents(
            cloned as Parameters<GrapesEditor['addComponents']>[0],
        );
        const firstInserted = Array.isArray(inserted) ? inserted[0] : inserted;
        if (firstInserted) grapesEditor.select(firstInserted);
        setIsDirty(true);
    }

    /** Loads the private autosave draft into GrapesJS and marks it unpublished. */
    async function handleDraftRestore() {
        if (!await confirmDiscardUnpublishedChanges()) return;
        setIsDraftRestoring(true);
        try {
            const result = await apiFetch<{
                draft: { projectJsonUrl: string; savedAt: string; size: number } | null;
            }>(`/api/projects/${pageId}/draft?channelId=${channelId}`);
            if (!result.draft) {
                setDraftInfo(null);
                setShowDraftPrompt(false);
                toast.info('Draft is no longer available.');
                return;
            }

            const data = await fetch(result.draft.projectJsonUrl).then((r) => r.json());
            const projectData = normalizeR2ProjectPayload(data);
            editorRef.current?.loadProjectData(projectData);
            lastAutosaveHashRef.current = JSON.stringify(projectData);
            setLastAutosavedAt(new Date(result.draft.savedAt));
            setDraftInfo({ ...result.draft, isNewerThanPublished: true });
            setIsDirty(true);
            setShowDraftPrompt(false);
            toast.success('Draft loaded');
        } catch (err) {
            toast.error(`Failed to load draft: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setIsDraftRestoring(false);
        }
    }

    /** Deletes the private autosave draft without changing the published page. */
    async function deleteCurrentDraft(): Promise<void> {
        const res = await fetch(`/api/projects/${pageId}/draft?channelId=${channelId}`, {
            method: 'DELETE',
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
            throw new Error(body.message ?? `HTTP ${res.status}`);
        }
        setDraftInfo(null);
        setLastAutosavedAt(null);
        setShowDraftPrompt(false);
        markCurrentEditorClean();
    }

    /** Explicitly discards the private autosave draft. */
    async function handleDraftDiscard() {
        setIsDraftDiscarding(true);
        try {
            await deleteCurrentDraft();
            toast.success('Draft discarded');
        } catch (err) {
            toast.error(`Failed to discard draft: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setIsDraftDiscarding(false);
        }
    }

    /** Keeps the published page loaded and removes the stale private draft. */
    async function handleKeepPublishedDraft() {
        if (draftInfo) {
            localStorage.setItem(`${DRAFT_DISMISS_PREFIX}:${getDraftPromptKey(draftInfo)}`, '1');
        }
        setIsDraftDiscarding(true);
        try {
            await deleteCurrentDraft();
            toast.success('Keeping published version');
        } catch (err) {
            // If delete fails, keep the local dismissal so the modal does not
            // immediately reopen and interrupt the merchant again.
            setDraftInfo(null);
            setLastAutosavedAt(null);
            setShowDraftPrompt(false);
            toast.error(`Failed to clear draft: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setIsDraftDiscarding(false);
        }
    }

    /** Handles icon-rail panel switching. Media and shortcuts open inline/modal respectively. */
    function handleRailPanelChange(panel: RailPanel | null) {
        if (panel === 'shortcuts') {
            setShowShortcutHelp(true);
            return;
        }
        // Media now renders inline inside EditorDrawer — toggle it like other panels.
        setActiveRailPanel(panel);
    }

    /**
     * Clears the entire canvas after confirmation. Runs GrapesJS's built-in
     * canvas-clear command which removes all components and resets CSS.
     */
    async function handleClearPage() {
        if (!grapesEditor) return;
        const ok = await confirm({
            title: 'Clear entire page?',
            message: 'All blocks will be removed. This can be undone with Ctrl+Z.',
            confirmLabel: 'Clear page',
            cancelLabel: 'Cancel',
            tone: 'danger',
        });
        if (!ok) return;
        grapesEditor.runCommand('core:canvas-clear');
        setIsDirty(true);
    }

    const brandCss = settings ? buildBrandCss(settings) : undefined;
    const tier = plan?.tier ?? 'free';
    const canUpload = tier !== 'free';

    return (
        <div className="flex h-screen flex-col overflow-hidden" style={{ background: 'var(--editor-bg)', color: 'var(--editor-text)' }}>
            {confirmDialog}
            <ShortcutHelpModal open={showShortcutHelp} onClose={() => setShowShortcutHelp(false)} />
            <CommandPalette
                editor={grapesEditor}
                open={showCommandPalette}
                isDirty={isDirty}
                isSaving={isSaving}
                onClose={() => setShowCommandPalette(false)}
                onSave={() => { void handleSave(); }}
                onPreview={handlePreview}
                onSaveBlock={() => setShowSaveBlock(true)}
                onOpenMedia={() => setShowMediaLibrary(true)}
                onShowHelp={() => setShowShortcutHelp(true)}
                onOpenPageOptions={() => handleRailPanelChange('page-options')}
                onOpenSettings={() => { window.location.href = '/settings'; }}
            />
            {showDraftPrompt && draftInfo && (
                <DraftRecoveryModal
                    savedAt={draftInfo.savedAt}
                    size={draftInfo.size}
                    isRestoring={isDraftRestoring}
                    isDiscarding={isDraftDiscarding}
                    onRestore={handleDraftRestore}
                    onDiscard={handleDraftDiscard}
                    onKeepPublished={handleKeepPublishedDraft}
                />
            )}
            {qualityReport && (
                <PublishChecklistModal
                    report={qualityReport}
                    preview={publishPreview}
                    isSaving={isSaving}
                    isSavingDraft={isSavingDraft}
                    onClose={() => {
                        setQualityReport(null);
                        setPublishPreview(null);
                    }}
                    onSelectIssue={handleQualityIssueSelect}
                    onSaveDraft={() => { void handleSavePrivateDraft(); }}
                    onContinue={() => {
                        const note = pendingSaveNote;
                        setQualityReport(null);
                        setPublishPreview(null);
                        setPendingSaveNote(undefined);
                        void handleSave(note, { skipChecklist: true });
                    }}
                />
            )}
            {showSaveBlock && grapesEditor && (
                <SaveBlockModal
                    editor={grapesEditor}
                    onSaved={() => setCustomBlockVersion((v) => v + 1)}
                    onClose={() => setShowSaveBlock(false)}
                />
            )}
            {showMediaLibrary && (
                <MediaLibrary
                    canUpload={canUpload}
                    onSelect={(url) => {
                        assetSelectCallbackRef.current?.(url);
                        setShowMediaLibrary(false);
                    }}
                    onClose={() => setShowMediaLibrary(false)}
                />
            )}
            <Toolbar
                editor={grapesEditor}
                isSaving={isSaving}
                lastSaved={lastSaved}
                isDirty={isDirty}
                onSave={handleSave}
                onPreview={handlePreview}
                onReload={handleReloadPage}
                onBack={handleBack}
                onClearPage={grapesEditor ? handleClearPage : undefined}
                pageName={pageName || `Page ${pageId}`}
                lastPublishedAt={loadResult?.lastPublishedAt}
                onRefresh={hasCatalogBlocks ? handleRefresh : undefined}
                isRefreshing={isRefreshing}
                onSaveBlock={grapesEditor ? () => setShowSaveBlock(true) : undefined}
                onDiscardDraft={draftInfo ? () => { void handleDraftDiscard(); } : undefined}
                isAutosaving={isAutosaving}
                lastAutosavedAt={lastAutosavedAt}
                qualityScore={loadResult?.latestQualityReportJson?.score}
                onShowCommandPalette={() => setShowCommandPalette(true)}
            />

            {/* Stale product data banner — shown when a store/product/updated webhook flagged this page */}
            {loadResult?.productDataStaleAt && !loadResult?.conflict && (
                <div className="flex items-center justify-between gap-3 border-b border-amber-800/50 bg-amber-950/40 px-4 py-2">
                    <p className="text-xs text-amber-300">
                        A product on this page was updated in BigCommerce. Refresh to bake the latest data into the published page.
                    </p>
                    <button
                        onClick={handleRefresh}
                        disabled={isRefreshing || isSaving}
                        className="shrink-0 rounded-md border border-amber-600/40 px-3 py-1 text-xs font-medium text-amber-300 hover:bg-amber-800/30 disabled:opacity-50 transition"
                    >
                        {isRefreshing ? 'Refreshing…' : 'Refresh now'}
                    </button>
                </div>
            )}

            {loadResult?.conflict && (
                <ConflictBanner
                    projectId={loadResult.projectId ?? ''}
                    revision={loadResult.revision ?? 1}
                    checksum={loadResult.checksum}
                    lastPublishedAt={loadResult.lastPublishedAt}
                    managedSection={loadResult.managedSection}
                    onRestore={handleConflictRestore}
                    onOverwrite={handleConflictOverwrite}
                    isLoading={isConflictLoading}
                />
            )}

            <div className="flex flex-1 overflow-hidden" style={{ background: 'var(--editor-bg)' }}>
                <EditorRail activePanel={activeRailPanel} onPanelChange={handleRailPanelChange} />
                <EditorDrawer
                    activePanel={activeRailPanel}
                    editor={grapesEditor}
                    selectedComponent={selectedComponent}
                    pageId={pageId}
                    channelId={channelId}
                    tier={tier}
                    customBlockVersion={customBlockVersion}
                    revisionRefreshKey={revisionRefreshKey}
                    onRevisionRestore={handleRevisionRestore}
                    onRevisionSectionInsert={handleRevisionSectionInsert}
                    pageName={pageName}
                    onPageNameChange={(name) => setPageName(name)}
                    onMediaSelect={(url) => {
                        // When media is selected from the inline drawer panel, copy URL
                        // to clipboard since there is no pending image callback in this flow.
                        navigator.clipboard?.writeText(url).catch(() => null);
                        toast.success('Image URL copied to clipboard — paste it into an image block.');
                    }}
                />

                {/* GrapesJS canvas — centre */}
                <div className="relative min-w-0 flex-1 overflow-hidden bg-[#e8e8e8]">
                    <Editor
                        editorRef={editorRef}
                        onReady={handleEditorReady}
                        onChange={handleChange}
                        brandCss={brandCss}
                        designTokens={settings?.designTokens ?? null}
                        onSave={() => { void handleSave(); }}
                        onShowHelp={() => setShowShortcutHelp(true)}
                        onShowCommandPalette={() => setShowCommandPalette(true)}
                    />
                    <FocalPointPicker editor={grapesEditor} />
                    <DeviceModeLabel editor={grapesEditor} />
                    {isEditorLoading && <EditorSkeleton pageName={pageName} />}
                </div>

                {/* Styles/properties inspector — right sidebar */}
                <div
                    className="w-64 shrink-0 overflow-hidden"
                    style={{ borderLeft: '1px solid var(--editor-border)' }}
                >
                    <RightSidebar
                        editor={grapesEditor}
                        selectedComponent={selectedComponent}
                        tier={tier}
                        designTokens={settings?.designTokens ?? null}
                    />
                </div>
            </div>
        </div>
    );
}

/**
 * Full-canvas skeleton overlay shown while GrapesJS is mounting and project
 * JSON is being fetched from R2. Sits above the GrapesJS container so there
 * is no flash of blank canvas during the 1–2s init window.
 *
 * Mimics the visual weight of a typical page layout (header band + content
 * rows) so the transition to live content feels smooth rather than jarring.
 */
function EditorSkeleton({ pageName }: { pageName: string }) {
    return (
        <div className="absolute inset-0 z-10 flex flex-col bg-white">
            {/* Simulated page top bar */}
            <div className="h-12 animate-pulse bg-zinc-100" />
            <div className="flex flex-1 flex-col gap-4 overflow-hidden p-6">
                {/* Hero block skeleton */}
                <div className="h-48 w-full animate-pulse rounded-lg bg-zinc-100" />
                {/* Two-column row */}
                <div className="flex gap-4">
                    <div className="h-32 flex-1 animate-pulse rounded-lg bg-zinc-100" />
                    <div className="h-32 flex-1 animate-pulse rounded-lg bg-zinc-100" />
                </div>
                {/* Text block skeleton */}
                <div className="space-y-2">
                    <div className="h-3 w-3/4 animate-pulse rounded bg-zinc-100" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-zinc-100" />
                </div>
            </div>
            {/* Loading label */}
            <div className="absolute inset-0 flex items-center justify-center">
                <div className="flex flex-col items-center gap-2 rounded-xl border border-zinc-200 bg-white/90 px-6 py-4 shadow-sm backdrop-blur-sm">
                    <div className="h-1 w-32 animate-pulse rounded-full bg-indigo-200" />
                    <p className="text-xs text-zinc-400">
                        {pageName ? `Loading "${pageName}"…` : 'Loading editor…'}
                    </p>
                </div>
            </div>
        </div>
    );
}
