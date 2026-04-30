import { type NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/admin-auth';
import { errorResponse } from '@/lib/http';
import { updateWidgetConfig, deleteWidgetConfig } from '@/lib/services/admin-templates';

type Params = { params: Promise<{ id: string; cid: string }> };
const hasOwn = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);

export async function PUT(request: NextRequest, { params }: Params) {
    try {
        await getAdminSession(request);
        const { cid } = await params;
        const body = await request.json();
        const data: Parameters<typeof updateWidgetConfig>[1] = {};

        if (hasOwn(body, 'name')) data.name = body.name;
        if (hasOwn(body, 'description')) data.description = body.description ?? null;
        if (hasOwn(body, 'previewImageUrl')) data.previewImageUrl = body.previewImageUrl ?? null;
        if (hasOwn(body, 'configJson')) data.configJson = body.configJson;
        if (hasOwn(body, 'styleJson')) data.styleJson = body.styleJson ?? null;
        if (hasOwn(body, 'isActive')) data.isActive = body.isActive;

        const config = await updateWidgetConfig(Number(cid), data);

        return NextResponse.json(config);
    } catch (error) {
        return errorResponse(error);
    }
}

export async function DELETE(request: NextRequest, { params }: Params) {
    try {
        await getAdminSession(request);
        const { cid } = await params;
        await deleteWidgetConfig(Number(cid));
        return new NextResponse(null, { status: 204 });
    } catch (error) {
        return errorResponse(error);
    }
}
