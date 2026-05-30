/**
 * @module client/components/editor/StyleTargetPanel
 * Shows where GrapesJS StyleManager edits will be written — a specific class
 * rule or inline to the selected element. Uses --editor-* CSS variables.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Component, Editor as GrapesEditor } from 'grapesjs';
import { Target } from 'lucide-react';
import {
    getAppliedCanvasClassNames,
    getCanvasClassLabel,
    getCanvasClasses,
    isCanvasClassName,
} from './class-system';

interface StyleTargetPanelProps {
    editor: GrapesEditor | null;
    component: Component | null;
}

interface StyleTargetState {
    className: string | null;
}

function getClassNameFromStyleTarget(target: unknown): string | null {
    if (!target || typeof target !== 'object') return null;
    const maybeRule = target as { selectorsToString?: (opts?: { skipState?: boolean }) => string };
    if (typeof maybeRule.selectorsToString !== 'function') return null;
    const selector = maybeRule.selectorsToString({ skipState: true });
    const className = selector.match(/\.([a-z0-9-]*ap-c-[a-z0-9-]+)/i)?.[1] ?? null;
    return className && isCanvasClassName(className) ? className : null;
}

export function StyleTargetPanel({ editor, component }: StyleTargetPanelProps) {
    const [targetState, setTargetState] = useState<StyleTargetState>({ className: null });
    const [version, setVersion] = useState(0);
    const classes = editor ? getCanvasClasses(editor) : [];
    const appliedClasses = useMemo(
        () => component ? getAppliedCanvasClassNames(component) : [],
        [component, version],
    );
    const firstAppliedClass = appliedClasses[0] ?? null;

    useEffect(() => {
        if (!editor) return;
        function refreshTarget() {
            setTargetState({ className: getClassNameFromStyleTarget(editor!.StyleManager.getSelected()) });
            setVersion((v) => v + 1);
        }
        editor.on('style:target component:selected component:update', refreshTarget);
        refreshTarget();
        return () => { editor.off('style:target component:selected component:update', refreshTarget); };
    }, [editor]);

    if (!editor || !component) return null;

    function editFirstClass() {
        if (!editor || !component || !firstAppliedClass) return;
        editor.StyleManager.select(`.${firstAppliedClass}`, { component });
    }

    if (targetState.className) {
        return (
            <div
                className="px-3 py-2"
                style={{
                    borderBottom: '1px solid var(--editor-border)',
                    background: 'var(--editor-accent-subtle)',
                }}
            >
                <div className="flex items-start gap-2">
                    <Target size={13} className="mt-0.5 shrink-0" style={{ color: 'var(--editor-accent)' }} />
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium" style={{ color: 'var(--editor-accent)' }}>
                            Editing class: {getCanvasClassLabel(classes, targetState.className)}
                        </p>
                        <p className="mt-0.5 text-[10px] leading-4" style={{ color: 'var(--editor-text-muted)' }}>
                            Style changes apply to every element using this class.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    if (appliedClasses.length > 0) {
        return (
            <div
                className="px-3 py-2"
                style={{ borderBottom: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
            >
                <div className="flex items-start gap-2">
                    <Target size={13} className="mt-0.5 shrink-0" style={{ color: 'var(--editor-text-faint)' }} />
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium" style={{ color: 'var(--editor-text)' }}>Class styling ready</p>
                        <p className="mt-0.5 text-[10px] leading-4" style={{ color: 'var(--editor-text-muted)' }}>
                            Style changes are written to the selected element's Canvas class.
                        </p>
                    </div>
                    {firstAppliedClass && (
                        <button
                            type="button"
                            onClick={editFirstClass}
                            className="shrink-0 rounded px-2 py-1 text-[10px] font-medium transition"
                            style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-secondary)' }}
                        >
                            Edit class
                        </button>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div
            className="px-3 py-2"
            style={{ borderBottom: '1px solid var(--editor-border)' }}
        >
            <div className="flex items-center gap-2 text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>
                <Target size={12} />
                <span>Canvas will create a class before applying styles.</span>
            </div>
        </div>
    );
}
