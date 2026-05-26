import { AppHeader } from '@/src/client/components/app-shell/app-header';
import { AppNav } from '@/src/client/components/app-shell/app-nav';
import { BillingStatusBanner } from '@/src/client/components/app-shell/billing-status-banner';

/**
 * Shared shell for all feature routes. Provides the persistent header, nav bar,
 * and billing status banner so each feature page only needs to render its own content.
 */
export default function FeaturesLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex h-dvh flex-col overflow-hidden bg-background">
            <AppHeader />
            <AppNav />
            <BillingStatusBanner />
            <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {children}
            </main>
        </div>
    );
}
