'use client';

import { useState } from 'react';
import { ChevronsUpDown, Check, AlertCircle } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from './command';
import { buttonVariants } from './button';
// buttonVariants used below to style PopoverTrigger without asChild slot composition,
// which avoids the React.Children.only error caused by duplicate React instances in the monorepo.
import { Label } from './label';
import { Skeleton } from './skeleton';
import { cn } from './utils';

export interface EntityOption {
    id: number;
    name: string;
}

interface ScopeError {
    status?: number;
}

interface Props {
    /** Entity options fetched by the caller. */
    items: EntityOption[];
    isLoading: boolean;
    /** Pass the SWR error object from useEntities(). Used to detect permission errors. */
    error?: ScopeError | null;
    value: string | null;
    onChange: (value: string | null) => void;
    disabled?: boolean;
    label?: string;
    /** Human-readable error message for scope/permission failures. */
    scopeErrorMessage?: string;
    /** Set to true when the template uses a singleton entity (home, contact-us) — renders nothing. */
    isSingleton?: boolean;
}

const DEFAULT_SCOPE_ERROR = 'Permission denied — re-install the app to grant access.';

/**
 * Template-aware entity picker. Purely presentational — caller passes `items`,
 * `isLoading`, and `error` from their own `useEntities()` hook.
 *
 * Renders null when `isSingleton` is true (home/contact pages need no entity id).
 * Surfaces install-scope problems inline via `scopeErrorMessage`.
 */
export function EntitySelector({
    items,
    isLoading,
    error,
    value,
    onChange,
    disabled,
    label = 'Page',
    scopeErrorMessage = DEFAULT_SCOPE_ERROR,
    isSingleton,
}: Props) {
    const [open, setOpen] = useState(false);

    if (isSingleton) return null;
    if (isLoading) return <Skeleton className="h-8 w-full rounded-md" />;

    // Surface install-scope problems inline instead of leaving the popover empty.
    const isPermissionError = error && (error.status === 401 || error.status === 403);
    if (isPermissionError) {
        return (
            <div className="flex items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive">
                <AlertCircle className="size-3.5 shrink-0" />
                {scopeErrorMessage}
            </div>
        );
    }

    const selected = items.find((item) => String(item.id) === value);

    return (
        <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">{label}</Label>
            <Popover open={open} onOpenChange={setOpen}>
                {/* Avoid asChild here — Radix Slot.Root calls React.Children.only, which
                    throws when packages/ui and the consuming app run separate React copies. */}
                <PopoverTrigger
                    role="combobox"
                    aria-expanded={open}
                    disabled={disabled || items.length === 0}
                    className={cn(
                        buttonVariants({ variant: 'outline' }),
                        'h-8 w-full justify-between px-3 text-sm font-normal',
                    )}
                >
                    <span className="truncate">
                        {selected
                            ? selected.name
                            : items.length === 0
                                ? 'No items found'
                                : `Select ${label.toLowerCase()}…`}
                    </span>
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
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
