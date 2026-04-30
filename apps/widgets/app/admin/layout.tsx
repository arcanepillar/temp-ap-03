import { cookies } from 'next/headers';
import Link from 'next/link';
import { decodePayload } from '@/lib/auth';

/**
 * Guards the entire /admin subtree. Decodes the session cookie directly (no DB call)
 * to check the store hash — the real per-route security is enforced at the API layer
 * via getAdminSession(). This keeps unauthorized users out of the UI without an extra
 * round trip.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    const cookieStore = await cookies();
    const encodedContext = cookieStore.get('bc_app_session')?.value;

    let storeHash: string | null = null;
    if (encodedContext) {
        try {
            const payload = decodePayload(encodedContext);
            storeHash = payload.context ?? null;
        } catch {
            // invalid or expired session — fall through to access denied
        }
    }

    const adminStoreHash = process.env.ADMIN_STORE_HASH;

    if (!adminStoreHash || storeHash !== adminStoreHash) {
        return (
            <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background text-sm text-muted-foreground">
                <p className="font-medium text-foreground">Access denied</p>
                <p>This page is only available to the app admin.</p>
                <Link href="/" className="text-primary underline underline-offset-4">
                    Back to app
                </Link>
            </div>
        );
    }

    return (
        <div className="flex h-dvh flex-col overflow-hidden bg-background">
            <header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-3">
                <div className="flex items-center gap-4">
                    <Link href="/admin" className="text-sm font-semibold hover:text-primary transition-colors">
                        Admin
                    </Link>
                    <nav className="flex items-center gap-1">
                        <Link
                            href="/admin/widget-templates"
                            className="rounded px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                        >
                            Widget Templates
                        </Link>
                    </nav>
                </div>
                <Link href="/" className="text-xs text-muted-foreground hover:text-foreground transition-colors">
                    ← Back to app
                </Link>
            </header>
            <main className="flex-1 overflow-y-auto">
                {children}
            </main>
        </div>
    );
}
