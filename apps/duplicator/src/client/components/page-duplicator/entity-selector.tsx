'use client';

import { EntitySelector as EntitySelectorUI } from '@arcane/ui';
import { useEntities } from '@/hooks/use-entities';
import { TEMPLATE_CONFIG } from '@/types';

interface Props {
    templateFile: string | null;
    channelId: number;
    value: string | null;
    onChange: (value: string | null) => void;
    disabled?: boolean;
    label?: string;
}

const SCOPE_ERRORS: Record<string, string> = {
    category: 'Requires store_v2_products_read_only scope.',
    product:  'Requires store_v2_products_read_only scope.',
    brand:    'Requires store_v2_products_read_only scope.',
    blog:     'Requires store_content_read_only scope.',
};

/**
 * Template-aware entity picker backed by the normalized `/api/bc/entities` route.
 * Thin app wrapper around `@arcane/ui`'s presentational `EntitySelector` — owns the
 * `useEntities` hook and `TEMPLATE_CONFIG` lookup so callers only pass `templateFile`
 * and `channelId`.
 */
export function EntitySelector({ templateFile, channelId, value, onChange, disabled, label = 'Page' }: Props) {
    const config = templateFile ? TEMPLATE_CONFIG[templateFile] : null;
    const entityType = config?.entityType ?? null;

    const { data, isLoading, error } = useEntities(
        entityType && !disabled ? entityType : null,
        channelId,
    );

    const scopeErrorMessage = entityType
        ? (SCOPE_ERRORS[entityType] ?? 'Permission denied — re-install the app to grant access.')
        : undefined;

    return (
        <EntitySelectorUI
            items={data?.data ?? []}
            isLoading={isLoading}
            error={error}
            value={value}
            onChange={onChange}
            disabled={disabled}
            label={label}
            scopeErrorMessage={scopeErrorMessage}
            // Singleton templates (home, contact-us) have no entityType and render nothing.
            isSingleton={!config || entityType === null}
        />
    );
}
