import type { Metadata } from 'next';
import './globals.css';
import { Toaster } from '@/components/ui/sonner';
import SessionProvider from '@/context/session';
import { AppShellProvider } from '@/context/app-shell';

export const metadata: Metadata = {
    title: 'Page Duplicator',
    description: 'Copy widget layouts between BigCommerce pages',
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en" className="h-full antialiased">
            <body className="min-h-full flex flex-col">
                {/* SessionProvider is client-only (search params + BC SDK). AppShellProvider
                    sits inside it so usePlan() SWR is ready before any route renders. */}
                <SessionProvider>
                    <AppShellProvider>
                        {children}
                    </AppShellProvider>
                </SessionProvider>
                <Toaster richColors closeButton />
            </body>
        </html>
    );
}
