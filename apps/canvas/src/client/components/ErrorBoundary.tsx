/**
 * @module client/components/ErrorBoundary
 * React error boundary that catches unhandled render/lifecycle errors and
 * shows a recovery UI instead of a blank white screen.
 *
 * Uses --editor-* CSS variables so it respects the active light/dark theme.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

interface ErrorBoundaryProps {
    children: ReactNode;
    context?: string;
    showBack?: boolean;
}

interface ErrorBoundaryState {
    error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
    constructor(props: ErrorBoundaryProps) {
        super(props);
        this.state = { error: null };
    }

    static getDerivedStateFromError(error: Error): ErrorBoundaryState {
        return { error };
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error('[Canvas] Unhandled render error', error, info.componentStack);
    }

    render() {
        if (!this.state.error) return this.props.children;

        const { context = 'app', showBack = false } = this.props;
        const isDev = process.env.NODE_ENV !== 'production';

        return (
            <div
                className="flex min-h-screen flex-col items-center justify-center px-6 py-12"
                style={{ background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
            >
                <div
                    className="w-full max-w-lg rounded-2xl p-8 shadow-2xl"
                    style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)' }}
                >
                    <div
                        className="mb-4 flex h-10 w-10 items-center justify-center rounded-full"
                        style={{ background: 'rgb(239 68 68 / 0.12)' }}
                    >
                        <AlertTriangle size={20} style={{ color: '#ef4444' }} />
                    </div>
                    <h1 className="mb-2 text-lg font-semibold" style={{ color: 'var(--editor-text)' }}>
                        Something went wrong
                    </h1>
                    <p className="mb-6 text-sm" style={{ color: 'var(--editor-text-muted)' }}>
                        The {context} encountered an unexpected error. Your unsaved changes may be lost.
                        {' '}Try reloading — if the problem persists, contact support.
                    </p>

                    {isDev && this.state.error && (
                        <pre
                            className="mb-6 overflow-x-auto rounded-lg p-4 text-[11px]"
                            style={{ background: 'var(--editor-surface-raised)', color: '#f87171' }}
                        >
                            {this.state.error.message}
                        </pre>
                    )}

                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => window.location.reload()}
                            className="rounded-md px-4 py-2 text-sm font-medium text-white transition"
                            style={{ background: 'var(--editor-accent)' }}
                        >
                            Reload page
                        </button>
                        {showBack && (
                            <a
                                href="/"
                                className="rounded-md px-4 py-2 text-sm transition"
                                style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                            >
                                ← Back to pages
                            </a>
                        )}
                    </div>
                </div>
            </div>
        );
    }
}
