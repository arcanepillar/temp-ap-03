'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';

export interface NewPageData {
    name: string;
    url: string;
    is_visible: boolean;
}

interface Props {
    value: NewPageData;
    onChange: (data: NewPageData) => void;
    disabled?: boolean;
}

/**
 * Controlled form for the "create new page" destination mode.
 */
export function NewPageForm({ value, onChange, disabled }: Props) {
    return (
        <div className="flex flex-col gap-3 rounded-md border border-border p-3">
            <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-page-name" className="text-xs text-muted-foreground">
                    Page name
                </Label>
                <Input
                    id="new-page-name"
                    className="h-8 text-sm"
                    placeholder="My new page"
                    value={value.name}
                    onChange={(e) => onChange({ ...value, name: e.target.value })}
                    disabled={disabled}
                />
            </div>

            <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-page-url" className="text-xs text-muted-foreground">
                    URL
                </Label>
                <Input
                    id="new-page-url"
                    className="h-8 text-sm"
                    placeholder="/my-new-page/"
                    value={value.url}
                    onChange={(e) => {
                        let url = e.target.value;
                        // BC requires URLs to start with /. Auto-prefix so the merchant doesn't
                        // have to think about it — silently correct rather than block.
                        if (url.length > 0 && !url.startsWith('/')) url = '/' + url;
                        onChange({ ...value, url });
                    }}
                    disabled={disabled}
                />
            </div>

            <div className="flex items-center gap-2">
                <Checkbox
                    id="new-page-visible"
                    checked={value.is_visible}
                    onCheckedChange={(c) => onChange({ ...value, is_visible: Boolean(c) })}
                    disabled={disabled}
                />
                <Label htmlFor="new-page-visible" className="cursor-pointer text-xs">
                    Visible on storefront
                </Label>
            </div>
        </div>
    );
}
