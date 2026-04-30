import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET() {
    try {
        // Simple DB liveness check — SELECT 1 equivalent via Prisma.
        await prisma.$queryRaw`SELECT 1`;
        return NextResponse.json({ status: 'ok' });
    } catch {
        return NextResponse.json({ status: 'error', detail: 'db unreachable' }, { status: 503 });
    }
}
