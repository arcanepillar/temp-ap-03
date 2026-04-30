'use client';

import dynamic from 'next/dynamic';

const FeatureHome = dynamic(
    () => import('./components/feature-home/feature-home').then((m) => ({ default: m.FeatureHome })),
    { ssr: false },
);

/**
 * Feature home is client-only: it seeds channel state from the URL, handles billing
 * redirect toasts, and renders the AppHeader which depends on SWR and the BC SDK.
 */
export default function Home() {
    return <FeatureHome />;
}
