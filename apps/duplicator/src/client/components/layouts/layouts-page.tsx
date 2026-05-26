'use client';

import { ExportPanel } from './export-panel';
import { ImportPanel } from './import-panel';

/**
 * Two-panel layout management page. Export and import are independent operations
 * so they live in separate components that manage their own selection state.
 */
export function LayoutsPage() {
    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                <p className="mb-6 text-xs text-muted-foreground">
                    Export a page&apos;s widget layout as a portable JSON file and import it to any page — including across stores.
                </p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <ExportPanel />
                    <ImportPanel />
                </div>
            </div>
        </div>
    );
}
