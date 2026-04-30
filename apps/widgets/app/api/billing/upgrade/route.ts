import { type NextRequest, NextResponse } from 'next/server';
import { getAppOrigin } from '@/lib/auth';

/**
 * Compatibility route for older upgrade links. The marketplace redirect flow is no
 * longer used; send merchants back into the embedded app with the billing page signal.
 */
const buildUpgradeRedirect = (request: NextRequest) => {
    const redirect = new URL('/', getAppOrigin());
    const context = request.nextUrl.searchParams.get('context');
    const tab = request.nextUrl.searchParams.get('tab');

    if (context) {
        redirect.searchParams.set('context', context);
    }

    if (tab) {
        redirect.searchParams.set('tab', tab);
    }

    redirect.searchParams.set('billing', 'legacy-upgrade');
    return redirect;
};

export async function GET(request: NextRequest) {
    return NextResponse.redirect(buildUpgradeRedirect(request));
}
