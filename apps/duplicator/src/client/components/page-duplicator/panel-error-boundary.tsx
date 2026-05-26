'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
    children: React.ReactNode;
    label?: string;
}

interface State {
    hasError: boolean;
    message: string;
}

/**
 * Contains unexpected client-side failures to a single panel so one broken subtree does
 * not blank the entire two-panel editor.
 */
export class PanelErrorBoundary extends React.Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = { hasError: false, message: '' };
    }

    static getDerivedStateFromError(error: Error): State {
        return { hasError: true, message: error.message };
    }

    reset = () => this.setState({ hasError: false, message: '' });

    render() {
        if (this.state.hasError) {
            return (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                    <AlertTriangle className="size-8 text-destructive/70" />
                    <div>
                        <p className="text-sm font-medium">
                            {this.props.label ?? 'Panel'} failed to load
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {this.state.message || 'An unexpected error occurred.'}
                        </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={this.reset}>
                        Try again
                    </Button>
                </div>
            );
        }
        return this.props.children;
    }
}
