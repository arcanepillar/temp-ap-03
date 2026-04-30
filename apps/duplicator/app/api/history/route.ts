import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, parsePositiveInteger } from '@/lib/http';
import { getDuplicationHistory } from '@/lib/db';
import { canPerformAction } from '@/lib/services/plan-enforcer';
import { getOrCreatePlan } from '@/lib/db';

/**
 * Returns recent duplication attempts for the current store once the caller's plan
 * is entitled to history access.
 */
export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        const plan = await getOrCreatePlan(session.storeHash);

        if (!canPerformAction(plan.tier, 'history')) {
            return NextResponse.json(
                { error: 'Duplication history requires the Starter plan or above.' },
                { status: 403 },
            );
        }

        const limitParam = request.nextUrl.searchParams.get('limit');
        // The UI is small and reverse chronological; cap server-side to prevent an
        // unbounded drawer payload if someone hand-edits the query string.
        const limit = limitParam ? Math.min(parsePositiveInteger(limitParam, 'limit'), 200) : 50;

        const history = await getDuplicationHistory(session.storeHash, limit);
        return NextResponse.json({ data: history });
    } catch (error) {
        return errorResponse(error);
    }
}
