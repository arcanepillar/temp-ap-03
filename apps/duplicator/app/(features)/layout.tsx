import { AppHeader } from '@/app/components/app-shell/app-header';
import { AppNav } from '@/app/components/app-shell/app-nav';

/**
 * Shared shell for all feature routes. Provides the persistent header and
 * route-based nav bar so each feature page only needs to render its own content.
 */
export default function FeaturesLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex h-dvh flex-col overflow-hidden bg-background">
            <AppHeader />
            <AppNav />
            <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {children}
            </main>
        </div>
    );
}
