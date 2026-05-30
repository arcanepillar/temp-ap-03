/**
 * @module client/components/editor/ClassPanel
 * Webflow-style class controls for the selected GrapesJS component.
 *
 * Classes are generated with an `ap-c-*` prefix and friendly labels are stored
 * in Canvas project JSON. Selecting a class as the style target tells GrapesJS
 * StyleManager to write CSS rules for that class instead of inline styles on
 * the selected component.
 *
 * UX model:
 *   - Applied classes shown as visual chips — compact, colour-coded by usage count.
 *   - "Apply existing" dropdown at the top so merchants can reuse classes immediately.
 *   - Clicking a chip selects that class as the style target.
 *   - Chips have inline rename (double-click) and remove (× button).
 *   - Store library collapsed by default — available for cross-page reuse.
 *
 * Styling uses --editor-* CSS variables from globals.css.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Component, Editor as GrapesEditor } from 'grapesjs';
import { Check, Cloud, Loader2, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import {
    addCanvasClass,
    createCanvasClassDefinition,
    getAppliedCanvasClassNames,
    getCanvasClassUsageCount,
    getCanvasClassLabel,
    getCanvasClassCssRules,
    getCanvasClasses,
    importCanvasClassCssRules,
    type CanvasClassDefinition,
} from './class-system';
import { useConfirmDialog } from './ConfirmDialog';

interface ClassPanelProps {
    editor: GrapesEditor | null;
    component: Component | null;
    canUseClasses: boolean;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, init);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

/** Lets merchants create, apply, remove, and target reusable visual classes. */
export function ClassPanel({ editor, component, canUseClasses }: ClassPanelProps) {
    const { confirm, dialog: confirmDialog } = useConfirmDialog();
    const [newLabel, setNewLabel] = useState('');
    const [version, setVersion] = useState(0);
    const [selectedToApply, setSelectedToApply] = useState('');
    const [editingClassId, setEditingClassId] = useState<string | null>(null);
    const [editingLabel, setEditingLabel] = useState('');
    const editInputRef = useRef<HTMLInputElement>(null);

    // Store library state
    const [storeClasses, setStoreClasses] = useState<CanvasClassDefinition[]>([]);
    const [isLoadingStore, setIsLoadingStore] = useState(false);
    const [showStoreLibrary, setShowStoreLibrary] = useState(false);
    const [syncingClassId, setSyncingClassId] = useState<string | null>(null);
    const [deletingStoreClassId, setDeletingStoreClassId] = useState<string | null>(null);
    const [editingStoreClassId, setEditingStoreClassId] = useState<string | null>(null);
    const [editingStoreLabel, setEditingStoreLabel] = useState('');

    const classes = editor ? getCanvasClasses(editor) : [];
    const appliedClassNames = component ? getAppliedCanvasClassNames(component) : [];
    const unappliedClasses = useMemo(
        () => classes.filter((cls) => !appliedClassNames.includes(cls.id)),
        [classes, appliedClassNames],
    );
    const localClassIds = useMemo(() => new Set(classes.map((cls) => cls.id)), [classes]);
    const appliedClassIds = useMemo(() => new Set(appliedClassNames), [appliedClassNames]);
    const usageCounts = useMemo(() => {
        if (!editor) return new Map<string, number>();
        return new Map(classes.map((cls) => [cls.id, getCanvasClassUsageCount(editor, cls.id)]));
    }, [editor, classes, version]);

    // Focus rename input when editing starts.
    useEffect(() => {
        if (editingClassId) editInputRef.current?.select();
    }, [editingClassId]);

    const loadStoreClasses = useCallback(() => {
        if (!canUseClasses) return;
        setIsLoadingStore(true);
        apiFetch<CanvasClassDefinition[]>('/api/classes')
            .then(setStoreClasses)
            .catch(() => setStoreClasses([]))
            .finally(() => setIsLoadingStore(false));
    }, [canUseClasses]);

    useEffect(() => {
        if (showStoreLibrary && storeClasses.length === 0) loadStoreClasses();
    }, [loadStoreClasses, showStoreLibrary, storeClasses.length]);

    function refresh() { setVersion((v) => v + 1); }

    function createAndApply() {
        if (!editor || !component || !newLabel.trim()) return;
        const classDef = createCanvasClassDefinition(newLabel.trim());
        addCanvasClass(editor, classDef);
        component.addClass(classDef.id);
        editor.StyleManager.select(`.${classDef.id}`, { component });
        setNewLabel('');
        refresh();
    }

    function applyExisting(classId: string) {
        if (!component || !classId) return;
        if (appliedClassNames.includes(classId)) { toast.info('Already applied'); return; }
        component.addClass(classId);
        if (editor) editor.StyleManager.select(`.${classId}`, { component });
        setSelectedToApply('');
        refresh();
    }

    function removeFromComponent(classId: string) {
        if (!editor || !component) return;
        component.removeClass(classId);
        const remaining = getAppliedCanvasClassNames(component)[0];
        if (remaining) editor.StyleManager.select(`.${remaining}`, { component });
        refresh();
    }

    function selectForEditing(classId: string) {
        if (!editor || !component) return;
        editor.StyleManager.select(`.${classId}`, { component });
    }

    function commitRename(classId: string) {
        if (!editor) return;
        const trimmed = editingLabel.trim();
        if (trimmed) {
            const existing = classes.find((c) => c.id === classId);
            if (existing) addCanvasClass(editor, { ...existing, label: trimmed });
            refresh();
        }
        setEditingClassId(null);
        setEditingLabel('');
    }

    async function publishToStore(classId: string) {
        if (!editor) return;
        const classDef = classes.find((cls) => cls.id === classId);
        if (!classDef) return;
        const existing = storeClasses.find((cls) => cls.id === classId);
        if (existing) {
            const ok = await confirm({
                title: 'Overwrite store class?',
                message: `Overwrite "${existing.label}" in the store library?`,
                confirmLabel: 'Overwrite',
            });
            if (!ok) return;
        }
        setSyncingClassId(classId);
        try {
            const saved = await apiFetch<CanvasClassDefinition>('/api/classes', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    classDef: { ...classDef, source: 'store', cssRules: getCanvasClassCssRules(editor, classId) },
                }),
            });
            setStoreClasses((prev) => [saved, ...prev.filter((c) => c.id !== saved.id)]);
            toast.success(`Published "${saved.label}" to store library`);
        } catch (err) {
            toast.error(`Publish failed: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setSyncingClassId(null);
        }
    }

    function importStoreClass(classDef: CanvasClassDefinition) {
        if (!editor || !component) return;
        if (appliedClassNames.includes(classDef.id)) { toast.info('Already applied'); return; }
        importCanvasClassCssRules(editor, classDef.cssRules);
        addCanvasClass(editor, { ...classDef, source: 'store' });
        component.addClass(classDef.id);
        editor.StyleManager.select(`.${classDef.id}`, { component });
        toast.success(`Imported "${classDef.label}"`);
        refresh();
    }

    async function renameStoreClass(classId: string) {
        const trimmed = editingStoreLabel.trim();
        if (!trimmed) return;
        setSyncingClassId(classId);
        try {
            const updated = await apiFetch<CanvasClassDefinition>(`/api/classes/${encodeURIComponent(classId)}`, {
                method: 'PATCH',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ label: trimmed }),
            });
            setStoreClasses((prev) => prev.map((c) => c.id === classId ? updated : c));
            const local = classes.find((c) => c.id === classId);
            if (editor && local) { addCanvasClass(editor, { ...local, label: updated.label }); refresh(); }
            setEditingStoreClassId(null);
            toast.success(`Renamed to "${updated.label}"`);
        } catch (err) {
            toast.error(`Rename failed: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setSyncingClassId(null);
        }
    }

    async function deleteStoreClass(classDef: CanvasClassDefinition) {
        const ok = await confirm({
            title: 'Delete store class?',
            message: `Delete "${classDef.label}" from the store library? Pages already using it keep their local copy.`,
            confirmLabel: 'Delete',
            tone: 'danger',
        });
        if (!ok) return;
        setDeletingStoreClassId(classDef.id);
        try {
            await fetch(`/api/classes/${encodeURIComponent(classDef.id)}`, { method: 'DELETE' });
            setStoreClasses((prev) => prev.filter((c) => c.id !== classDef.id));
            toast.success(`Deleted "${classDef.label}"`);
        } catch (err) {
            toast.error(`Delete failed: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setDeletingStoreClassId(null);
        }
    }

    if (!component || !editor) return null;

    if (!canUseClasses) {
        return (
            <div className="px-3 py-3" style={{ borderBottom: '1px solid var(--editor-border)' }}>
                <p className="text-[9px] font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--editor-text-faint)' }}>Classes</p>
                <p className="text-[10px] rounded p-2" style={{ color: 'var(--editor-text-muted)', background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)' }}>
                    Reusable classes are available on Starter and higher plans.
                </p>
            </div>
        );
    }

    return (
        <div className="px-3 py-3" style={{ borderBottom: '1px solid var(--editor-border)' }} data-version={version}>
            {confirmDialog}

            {/* Section header */}
            <p className="mb-2 text-[9px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                Classes
            </p>

            {/* Applied class chips */}
            {appliedClassNames.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1">
                    {appliedClassNames.map((classId) => {
                        const label = getCanvasClassLabel(classes, classId);
                        const uses = usageCounts.get(classId) ?? 0;
                        const isEditing = editingClassId === classId;
                        const isInStore = storeClasses.some((c) => c.id === classId);

                        return (
                            <div
                                key={classId}
                                className="group flex items-center gap-0.5 rounded-full pl-2.5 pr-1 py-0.5 text-[10px] font-medium transition cursor-pointer"
                                style={{
                                    background: 'var(--editor-accent-subtle)',
                                    border: '1px solid var(--editor-accent)',
                                    color: 'var(--editor-accent)',
                                }}
                                onClick={() => selectForEditing(classId)}
                                title={`${uses} element${uses !== 1 ? 's' : ''} using this class — click to edit styles`}
                            >
                                {isEditing ? (
                                    <input
                                        ref={editInputRef}
                                        type="text"
                                        value={editingLabel}
                                        onChange={(e) => setEditingLabel(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') { e.stopPropagation(); commitRename(classId); }
                                            if (e.key === 'Escape') { setEditingClassId(null); }
                                        }}
                                        onClick={(e) => e.stopPropagation()}
                                        className="w-24 rounded text-[10px] px-1 outline-none"
                                        style={{ background: 'var(--editor-surface)', color: 'var(--editor-text)', border: '1px solid var(--editor-accent)' }}
                                    />
                                ) : (
                                    <span
                                        onDoubleClick={(e) => {
                                            e.stopPropagation();
                                            setEditingClassId(classId);
                                            setEditingLabel(label);
                                        }}
                                        title="Double-click to rename"
                                    >
                                        {label}
                                    </span>
                                )}

                                {isEditing ? (
                                    <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); commitRename(classId); }}
                                        className="ml-0.5 rounded-full p-0.5"
                                        style={{ color: 'var(--editor-accent)' }}
                                        title="Save name"
                                    >
                                        <Check size={9} />
                                    </button>
                                ) : (
                                    <>
                                        {/* Usage count badge */}
                                        <span
                                            className="mx-1 rounded-full px-1 text-[8px] font-bold"
                                            style={{ background: 'var(--editor-accent)', color: '#fff', opacity: 0.8 }}
                                        >
                                            {uses}
                                        </span>

                                        {/* Store badge */}
                                        {isInStore && (
                                            <span className="mr-0.5 text-[8px]" title="Published to store library">☁</span>
                                        )}

                                        {/* Publish to store */}
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); void publishToStore(classId); }}
                                            disabled={syncingClassId === classId}
                                            className="rounded-full p-0.5 opacity-0 transition group-hover:opacity-100"
                                            style={{ color: 'var(--editor-accent)' }}
                                            title="Publish to store library"
                                        >
                                            {syncingClassId === classId
                                                ? <Loader2 size={9} className="animate-spin" />
                                                : <Cloud size={9} />}
                                        </button>

                                        {/* Remove chip */}
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); removeFromComponent(classId); }}
                                            className="rounded-full p-0.5 opacity-60 transition hover:opacity-100"
                                            style={{ color: 'var(--editor-accent)' }}
                                            title="Remove class from this element"
                                        >
                                            <X size={9} />
                                        </button>
                                    </>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Create new class */}
            <form
                className="flex gap-1 mb-2"
                onSubmit={(e) => { e.preventDefault(); createAndApply(); }}
            >
                <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="New class…"
                    maxLength={40}
                    className="flex-1 min-w-0 rounded text-[11px] px-2 py-1 outline-none transition"
                    style={{
                        background: 'var(--editor-surface-raised)',
                        border: '1px solid var(--editor-border)',
                        color: 'var(--editor-text)',
                    }}
                    onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--editor-accent)'; }}
                    onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--editor-border)'; }}
                />
                <button
                    type="submit"
                    disabled={!newLabel.trim()}
                    className="rounded px-2 text-white transition disabled:cursor-not-allowed disabled:opacity-50"
                    style={{ background: 'var(--editor-accent)' }}
                    title="Create class and apply"
                >
                    <Plus size={13} />
                </button>
            </form>

            {/* Apply existing class */}
            {unappliedClasses.length > 0 && (
                <div className="flex gap-1 mb-1">
                    <select
                        value={selectedToApply}
                        onChange={(e) => setSelectedToApply(e.target.value)}
                        className="flex-1 min-w-0 rounded text-[11px] px-1.5 py-1 outline-none transition"
                        style={{
                            background: 'var(--editor-surface-raised)',
                            border: '1px solid var(--editor-border)',
                            color: 'var(--editor-text)',
                        }}
                    >
                        <option value="">Apply existing class…</option>
                        {unappliedClasses.map((cls) => (
                            <option key={cls.id} value={cls.id}>{cls.label}</option>
                        ))}
                    </select>
                    <button
                        type="button"
                        onClick={() => applyExisting(selectedToApply)}
                        disabled={!selectedToApply}
                        className="rounded px-2 py-1 text-[10px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
                        style={{
                            border: '1px solid var(--editor-accent)',
                            color: 'var(--editor-accent)',
                            background: 'var(--editor-accent-subtle)',
                        }}
                    >
                        Apply
                    </button>
                </div>
            )}

            {/* Store library — collapsed by default */}
            <div className="mt-2">
                <div className="flex items-center justify-between mb-1">
                    <button
                        type="button"
                        onClick={() => setShowStoreLibrary((v) => !v)}
                        className="text-[9px] font-medium transition"
                        style={{ color: 'var(--editor-text-faint)' }}
                    >
                        Store library {showStoreLibrary ? '−' : '+'}
                    </button>
                    {showStoreLibrary && (
                        <button
                            type="button"
                            onClick={loadStoreClasses}
                            disabled={isLoadingStore}
                            title="Refresh"
                            className="rounded p-0.5 transition"
                            style={{ color: 'var(--editor-text-faint)' }}
                        >
                            <RefreshCw size={9} className={isLoadingStore ? 'animate-spin' : ''} />
                        </button>
                    )}
                </div>

                {showStoreLibrary && (
                    storeClasses.length === 0 && !isLoadingStore ? (
                        <p className="text-[10px] rounded p-2" style={{ color: 'var(--editor-text-faint)', background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)' }}>
                            Publish a class (☁ button on a chip) to reuse it across pages.
                        </p>
                    ) : (
                        <div className="max-h-44 space-y-1 overflow-y-auto">
                            {storeClasses.map((cls) => {
                                const inProject = localClassIds.has(cls.id);
                                const isApplied = appliedClassIds.has(cls.id);
                                const isEditing = editingStoreClassId === cls.id;
                                return (
                                    <div
                                        key={cls.id}
                                        className="flex items-center gap-1 rounded px-2 py-1.5 text-[10px]"
                                        style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)' }}
                                    >
                                        {isEditing ? (
                                            <>
                                                <input
                                                    type="text"
                                                    value={editingStoreLabel}
                                                    onChange={(e) => setEditingStoreLabel(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') void renameStoreClass(cls.id);
                                                        if (e.key === 'Escape') setEditingStoreClassId(null);
                                                    }}
                                                    className="flex-1 min-w-0 rounded px-1.5 py-0.5 text-[10px] outline-none"
                                                    style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-accent)', color: 'var(--editor-text)' }}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => void renameStoreClass(cls.id)}
                                                    disabled={!editingStoreLabel.trim() || syncingClassId === cls.id}
                                                    className="rounded p-0.5 disabled:opacity-40"
                                                    style={{ color: 'var(--editor-accent)' }}
                                                    title="Save"
                                                >
                                                    {syncingClassId === cls.id ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} />}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingStoreClassId(null)}
                                                    className="rounded p-0.5"
                                                    style={{ color: 'var(--editor-text-faint)' }}
                                                    title="Cancel"
                                                >
                                                    <X size={10} />
                                                </button>
                                            </>
                                        ) : (
                                            <>
                                                <span
                                                    className="flex-1 min-w-0 truncate font-medium cursor-pointer"
                                                    style={{ color: 'var(--editor-text)' }}
                                                    onDoubleClick={() => { setEditingStoreClassId(cls.id); setEditingStoreLabel(cls.label); }}
                                                    title="Double-click to rename"
                                                >
                                                    {cls.label}
                                                </span>
                                                <span className="text-[9px]" style={{ color: 'var(--editor-text-faint)' }}>
                                                    {isApplied ? 'Applied' : inProject ? `${usageCounts.get(cls.id) ?? 0}×` : 'Store'}
                                                </span>
                                                {!isApplied && (
                                                    <button
                                                        type="button"
                                                        onClick={() => inProject ? applyExisting(cls.id) : importStoreClass(cls)}
                                                        className="rounded px-1.5 py-0.5 text-[9px] font-medium transition"
                                                        style={{ border: '1px solid var(--editor-accent)', color: 'var(--editor-accent)', background: 'var(--editor-accent-subtle)' }}
                                                    >
                                                        {inProject ? 'Apply' : 'Import'}
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => { void deleteStoreClass(cls); }}
                                                    disabled={deletingStoreClassId === cls.id}
                                                    className="rounded p-0.5 transition disabled:opacity-40"
                                                    style={{ color: 'var(--editor-text-faint)' }}
                                                    title="Delete from store library"
                                                    onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#ef4444'; }}
                                                    onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text-faint)'; }}
                                                >
                                                    {deletingStoreClassId === cls.id ? <Loader2 size={10} className="animate-spin" /> : <Trash2 size={10} />}
                                                </button>
                                            </>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )
                )}
            </div>
        </div>
    );
}
