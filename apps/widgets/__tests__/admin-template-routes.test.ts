import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    getAdminSessionMock,
    updateWidgetConfigMock,
    updateWidgetTemplateMock,
} = vi.hoisted(() => ({
    getAdminSessionMock: vi.fn(),
    updateWidgetConfigMock: vi.fn(),
    updateWidgetTemplateMock: vi.fn(),
}));

vi.mock('@/lib/admin-auth', () => ({
    getAdminSession: getAdminSessionMock,
}));

vi.mock('@/lib/services/admin-templates', () => ({
    deleteWidgetConfig: vi.fn(),
    deleteWidgetTemplate: vi.fn(),
    getWidgetTemplate: vi.fn(),
    updateWidgetConfig: updateWidgetConfigMock,
    updateWidgetTemplate: updateWidgetTemplateMock,
}));

import { PUT as updateTemplatePut } from '@/app/api/admin/widget-templates/[id]/route';
import { PUT as updateConfigPut } from '@/app/api/admin/widget-templates/[id]/configs/[cid]/route';

const makeJsonRequest = (body: unknown) =>
    new Request('http://localhost/api/admin/test', {
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
        method: 'PUT',
    });

describe('admin widget template route updates', () => {
    beforeEach(() => {
        getAdminSessionMock.mockResolvedValue({ storeHash: 'abc123' });
        updateWidgetTemplateMock.mockResolvedValue({ id: 42, isActive: false });
        updateWidgetConfigMock.mockResolvedValue({ id: 9, isActive: false });
    });

    afterEach(() => {
        vi.resetAllMocks();
    });

    it('does not clear template body or schema when a partial update omits them', async () => {
        const response = await updateTemplatePut(
            makeJsonRequest({ isActive: false }) as never,
            { params: Promise.resolve({ id: '42' }) },
        );

        expect(response.status).toBe(200);
        expect(updateWidgetTemplateMock).toHaveBeenCalledWith(42, { isActive: false });
    });

    it('does not clear config JSON or optional fields when a partial update omits them', async () => {
        const response = await updateConfigPut(
            makeJsonRequest({ isActive: false }) as never,
            { params: Promise.resolve({ id: '42', cid: '9' }) },
        );

        expect(response.status).toBe(200);
        expect(updateWidgetConfigMock).toHaveBeenCalledWith(9, { isActive: false });
    });
});
