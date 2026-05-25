'use client';

import { useState } from 'react';
import { ChevronsUpDown, Check, AlertCircle } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from '@/components/ui/command';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useEntities } from '@/hooks/use-entities';
import { TEMPLATE_CONFIG } from '@/types';
import { cn } from '@/lib/utils';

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
 */
export function EntitySelector({ templateFile, channelId, value, onChange, disabled, label = 'Page' }: Props) {
    const [open, setOpen] = useState(false);

    const config = templateFile ? TEMPLATE_CONFIG[templateFile] : null;
    const entityType = config?.entityType ?? null;

    const { data, isLoading, error } = useEntities(
        entityType && !disabled ? entityType : null,
        channelId,
    );

    // Templates like home/contact resolve without an entity id.
    if (!config || entityType === null) return null;

    if (isLoading) return <Skeleton className="h-8 w-full rounded-md" />;

    // Surface install-scope problems inline instead of leaving the popover empty.
    const isPermissionError = error && (error.status === 401 || error.status === 403);
    if (isPermissionError) {
        return (
            <div className="flex items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive">
                <AlertCircle className="size-3.5 shrink-0" />
                {SCOPE_ERRORS[entityType] ?? 'Permission denied — re-install the app to grant access.'}
            </div>
        );
    }

    const items = data?.data ?? [];
    const selected = items.find((item) => String(item.id) === value);

    return (
        <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">{label}</Label>
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button
                        variant="outline"
                        role="combobox"
                        aria-expanded={open}
                        disabled={disabled || items.length === 0}
                        className="h-8 w-full justify-between px-3 text-sm font-normal"
                    >
                        <span className="truncate">
                            {selected
                                ? selected.name
                                : items.length === 0
                                    ? 'No items found'
                                    : `Select ${label.toLowerCase()}…`}
                        </span>
                        <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
                    </Button>
                </PopoverTrigger>
                <PopoverContent
                    className="w-(--radix-popover-trigger-width) p-0"
                    align="start"
                >
                    <Command>
                        <CommandInput placeholder={`Search ${label.toLowerCase()}…`} />
                        <CommandList>
                            <CommandEmpty>No results found.</CommandEmpty>
                            <CommandGroup>
                                {value && (
                                    <CommandItem
                                        value="__clear__"
                                        onSelect={() => { onChange(null); setOpen(false); }}
                                        className="text-muted-foreground"
                                    >
                                        <Check className={cn('mr-2 size-4', value ? 'opacity-0' : 'opacity-100')} />
                                        Clear selection
                                    </CommandItem>
                                )}
                                {items.map((item) => (
                                    <CommandItem
                                        key={item.id}
                                        value={`${item.name} ${item.id}`}
                                        onSelect={() => {
                                            onChange(String(item.id));
                                            setOpen(false);
                                        }}
                                        data-checked={String(item.id) === value}
                                    >
                                        <Check
                                            className={cn(
                                                'mr-2 size-4 shrink-0',
                                                String(item.id) === value ? 'opacity-100' : 'opacity-0',
                                            )}
                                        />
                                        <span className="truncate">{item.name}</span>
                                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                                            #{item.id}
                                        </span>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>
        </div>
    );
}
