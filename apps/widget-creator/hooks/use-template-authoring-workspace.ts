'use client';

/**
 * @module use-template-authoring-workspace
 *
 * Aggregates all expensive, schema-derived workspace computations into one
 * memoised hook so the template editor components can share results without
 * each computing them independently. All computations are deferred to
 * useMemo and rerun only when the relevant authoring input slices change.
 */
import { useMemo } from 'react';
import {
    buildTemplatePreviewDocument,
    collectTemplateVariablesFromSchema,
    getTemplateChangeSummary,
    getTemplateEditorDiagnostics,
    validateTemplateAuthoringInput,
    type TemplateAuthoringInput,
} from '@/lib/template-authoring';

/**
 * Derives the full authoring workspace from the current and previous template
 * authoring inputs. Returns:
 * - `templateVariables` – schema-derived Handlebars variable names for autocomplete
 * - `validationReport` – errors and warnings used to gate the save action
 * - `editorDiagnostics` – linter markers wired into the code editors
 * - `previewDoc` – a full HTML document for the iframe preview
 * - `changeSummary` – diff metadata shown in the Publish step
 */
export function useTemplateAuthoringWorkspace(
    currentAuthoring: TemplateAuthoringInput,
    previousAuthoring: TemplateAuthoringInput | null,
) {
    const templateVariables = useMemo(
        () => collectTemplateVariablesFromSchema(currentAuthoring.schema),
        [currentAuthoring.schema],
    );
    const validationReport = useMemo(
        () => validateTemplateAuthoringInput(currentAuthoring),
        [currentAuthoring],
    );
    const editorDiagnostics = useMemo(
        () => getTemplateEditorDiagnostics(validationReport),
        [validationReport],
    );
    const previewDoc = useMemo(
        () => buildTemplatePreviewDocument(currentAuthoring),
        [currentAuthoring],
    );
    const changeSummary = useMemo(
        () => getTemplateChangeSummary(previousAuthoring, currentAuthoring),
        [currentAuthoring, previousAuthoring],
    );

    return {
        templateVariables,
        validationReport,
        editorDiagnostics,
        previewDoc,
        changeSummary,
    };
}
