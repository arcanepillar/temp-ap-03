import { type NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/admin-auth';
import { errorResponse } from '@/lib/http';
import { listWidgetConfigs, createWidgetConfig } from '@/lib/services/admin-templates';

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params) {
    try {
        await getAdminSession(request);
        const { id } = await params;
        const configs = await listWidgetConfigs(Number(id));
        return NextResponse.json(configs);
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request: NextRequest, { params }: Params) {
    try {
        await getAdminSession(request);
        const { id } = await params;
        const body = await request.json();

        if (!body.name || !body.configJson) {
            return NextResponse.json({ error: 'name and configJson are required' }, { status: 400 });
        }

        const config = await createWidgetConfig({
            widgetTemplateId: Number(id),
            name: body.name,
            description: body.description ?? null,
            previewImageUrl: body.previewImageUrl ?? null,
            configJson: body.configJson,
            styleJson: body.styleJson ?? null,
            isActive: body.isActive ?? true,
        });

        return NextResponse.json(config, { status: 201 });
    } catch (error) {
        return errorResponse(error);
    }
}
