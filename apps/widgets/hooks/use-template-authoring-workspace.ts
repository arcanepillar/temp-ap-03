'use client';

import { useMemo } from 'react';
import {
    buildTemplatePreviewDocument,
    collectTemplateVariablesFromSchema,
    getTemplateChangeSummary,
    getTemplateEditorDiagnostics,
    validateTemplateAuthoringInput,
    type TemplateAuthoringInput,
} from '@/lib/template-authoring';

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
