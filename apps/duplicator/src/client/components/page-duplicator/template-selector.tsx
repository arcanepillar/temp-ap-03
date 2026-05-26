'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectSeparator } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useHydrated } from '@/hooks/use-hydrated';
import { TEMPLATE_CONFIG } from '@/types';

interface Props {
    value: string | null;
    onChange: (value: string) => void;
    disabled?: boolean;
    id?: string;
    /** Template keys to hide from the list (e.g. exclude the source template from destination choices). */
    excludeKeys?: string[];
}

// Templates requiring only store_v2_content scope
const CONTENT_TEMPLATES = ['pages/home', 'pages/page', 'pages/contact-us'];

// Templates requiring store_v2_products_read_only in addition
const CATALOG_TEMPLATES = ['pages/category', 'pages/product', 'pages/brand'];

// Templates requiring store_content scope
const BLOG_TEMPLATES = ['pages/blog-post'];

/**
 * Hydration-safe template selector. The skeleton avoids Radix-generated id drift
 * between the server render and the first client render.
 */
export function TemplateSelector({ value, onChange, disabled, id = 'template-select', excludeKeys }: Props) {
    const isHydrated = useHydrated();
    const excluded = new Set(excludeKeys ?? []);

    const visibleContent  = CONTENT_TEMPLATES.filter((k) => !excluded.has(k));
    const visibleCatalog  = CATALOG_TEMPLATES.filter((k) => !excluded.has(k));
    const visibleBlog     = BLOG_TEMPLATES.filter((k) => !excluded.has(k));

    return (
        <div className="flex flex-col gap-1.5">
            <Label htmlFor={id} className="text-xs text-muted-foreground">
                Template
            </Label>
            {!isHydrated ? (
                <Skeleton className="h-8 w-full rounded-md" />
            ) : (
                <Select
                    value={value ?? ''}
                    onValueChange={onChange}
                    disabled={disabled}
                >
                    <SelectTrigger id={id} className="h-8 text-sm">
                        <SelectValue placeholder="Select template…" />
                    </SelectTrigger>
                    <SelectContent>
                        {visibleContent.map((key) => (
                            <SelectItem key={key} value={key}>
                                {TEMPLATE_CONFIG[key].label}
                            </SelectItem>
                        ))}
                        {visibleContent.length > 0 && visibleCatalog.length > 0 && <SelectSeparator />}
                        {visibleCatalog.map((key) => (
                            <SelectItem key={key} value={key}>
                                {TEMPLATE_CONFIG[key].label}
                            </SelectItem>
                        ))}
                        {(visibleContent.length > 0 || visibleCatalog.length > 0) && visibleBlog.length > 0 && <SelectSeparator />}
                        {visibleBlog.map((key) => (
                            <SelectItem key={key} value={key}>
                                {TEMPLATE_CONFIG[key].label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            )}
        </div>
    );
}
