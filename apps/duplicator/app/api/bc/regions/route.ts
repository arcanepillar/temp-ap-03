import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError } from '@/lib/http';
import { getRegions } from '@/lib/services/bigcommerce-content';

/**
 * Returns the region names defined by a template file. Used client-side to scaffold
 * empty region shells before any page widgets have been placed.
 */
export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const templateFile = request.nextUrl.searchParams.get('template_file');
        if (!templateFile) throw createHttpError(400, 'template_file is required.');

        const regions = await getRegions(session.accessToken, session.storeHash, templateFile);
        return NextResponse.json({ data: regions });
    } catch (error) {
        return errorResponse(error);
    }
}
