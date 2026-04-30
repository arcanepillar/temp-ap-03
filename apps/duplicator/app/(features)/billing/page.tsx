'use client';

import dynamic from 'next/dynamic';

const BillingPage = dynamic(
    () => import('../../components/page-duplicator/billing-page').then((m) => ({ default: m.BillingPage })),
    { ssr: false },
);

/**
 * Standalone billing and plan management page. Client-only for the same reasons as the
 * main app shell: SWR, session cookie state, and embedded-app SDK interactions are not
 * meaningful during server rendering.
 */
export default function BillingRoute() {
    return <BillingPage />;
}
