import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@/src/server/app';
import { createHttpError } from '@/lib/http-core';

const {
    getAdminSessionMock,
    listWidgetTemplatesMock,
    createWidgetTemplateMock,
    getWidgetTemplateMock,
    updateWidgetTemplateMock,
    deleteWidgetTemplateMock,
    listWidgetConfigsMock,
    createWidgetConfigMock,
    updateWidgetConfigMock,
    deleteWidgetConfigMock,
    validateTemplateAuthoringInputMock,
} = vi.hoisted(() => ({
    getAdminSessionMock: vi.fn(),
    listWidgetTemplatesMock: vi.fn(),
    createWidgetTemplateMock: vi.fn(),
    getWidgetTemplateMock: vi.fn(),
    updateWidgetTemplateMock: vi.fn(),
    deleteWidgetTemplateMock: vi.fn(),
    listWidgetConfigsMock: vi.fn(),
    createWidgetConfigMock: vi.fn(),
    updateWidgetConfigMock: vi.fn(),
    deleteWidgetConfigMock: vi.fn(),
    validateTemplateAuthoringInputMock: vi.fn(),
}));

vi.mock('@/lib/admin-auth', () => ({
    getAdminSessionFromRequest: getAdminSessionMock,
}));

vi.mock('@/lib/services/admin-templates', () => ({
    listWidgetTemplates: listWidgetTemplatesMock,
    createWidgetTemplate: createWidgetTemplateMock,
    getWidgetTemplate: getWidgetTemplateMock,
    updateWidgetTemplate: updateWidgetTemplateMock,
    deleteWidgetTemplate: deleteWidgetTemplateMock,
    listWidgetConfigs: listWidgetConfigsMock,
    createWidgetConfig: createWidgetConfigMock,
    updateWidgetConfig: updateWidgetConfigMock,
    deleteWidgetConfig: deleteWidgetConfigMock,
}));

vi.mock('@/lib/template-authoring', () => ({
    validateTemplateAuthoringInput: validateTemplateAuthoringInputMock,
}));

const request = (path: string, init?: RequestInit) =>
    createApp({ appSlug: 'widgets' }).request(path, init);

const makeJsonRequest = (method: 'POST' | 'PUT', body: unknown) =>
    ({
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
        method,
    }) satisfies RequestInit;

const listTemplatesGet = () => request('/api/admin/widget-templates');
const createTemplatePost = (init: RequestInit) => request('/api/admin/widget-templates', init);
const getTemplateGet = (id: string) => request(`/api/admin/widget-templates/${id}`);
const updateTemplatePut = (id: string, init: RequestInit) =>
    request(`/api/admin/widget-templates/${id}`, init);
const deleteTemplateDel = (id: string) =>
    request(`/api/admin/widget-templates/${id}`, { method: 'DELETE' });
const listConfigsGet = (id: string) => request(`/api/admin/widget-templates/${id}/configs`);
const createConfigPost = (id: string, init: RequestInit) =>
    request(`/api/admin/widget-templates/${id}/configs`, init);
const updateConfigPut = (id: string, cid: string, init: RequestInit) =>
    request(`/api/admin/widget-templates/${id}/configs/${cid}`, init);
const deleteConfigDel = (id: string, cid: string) =>
    request(`/api/admin/widget-templates/${id}/configs/${cid}`, { method: 'DELETE' });

// ── Widget templates ─────────────────────────────────────────────────────────

describe('admin widget templates CRUD', () => {
    const TEMPLATE = { id: 42, name: 'Hero Banner', slug: 'hero-banner', isActive: true };

    beforeEach(() => {
        getAdminSessionMock.mockResolvedValue({ storeHash: 'abc123' });
        validateTemplateAuthoringInputMock.mockReturnValue({ errors: [] });
        listWidgetTemplatesMock.mockResolvedValue([TEMPLATE]);
        createWidgetTemplateMock.mockResolvedValue({ ...TEMPLATE, id: 43 });
        getWidgetTemplateMock.mockResolvedValue(TEMPLATE);
        updateWidgetTemplateMock.mockResolvedValue({ ...TEMPLATE, isActive: false });
        deleteWidgetTemplateMock.mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.resetAllMocks();
    });

    it('GET / lists all templates', async () => {
        const response = await listTemplatesGet();

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual([TEMPLATE]);
        expect(listWidgetTemplatesMock).toHaveBeenCalledOnce();
    });

    it('GET / returns an error response when admin session is invalid', async () => {
        getAdminSessionMock.mockRejectedValue(createHttpError(403, 'Forbidden'));

        const response = await listTemplatesGet();

        expect(response.status).toBe(403);
    });

    it('POST / creates a new template', async () => {
        const response = await createTemplatePost(
            makeJsonRequest('POST', { name: 'Hero Banner', slug: 'hero-banner', templateHtml: '<div />' }) as never,
        );

        expect(response.status).toBe(201);
        await expect(response.json()).resolves.toMatchObject({ id: 43, name: 'Hero Banner' });
        expect(createWidgetTemplateMock).toHaveBeenCalledWith(expect.objectContaining({
            name: 'Hero Banner',
            slug: 'hero-banner',
        }));
    });

    it('POST / rejects when name is missing', async () => {
        const response = await createTemplatePost(
            makeJsonRequest('POST', { slug: 'hero-banner' }) as never,
        );

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: 'name and slug are required' });
    });

    it('POST / rejects when slug is missing', async () => {
        const response = await createTemplatePost(
            makeJsonRequest('POST', { name: 'Hero Banner' }) as never,
        );

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: 'name and slug are required' });
    });

    it('POST / rejects when template authoring validation fails', async () => {
        validateTemplateAuthoringInputMock.mockReturnValue({
            errors: [{ message: 'Invalid storefront query.' }],
        });

        const response = await createTemplatePost(
            makeJsonRequest('POST', {
                name: 'Bad Widget',
                slug: 'bad-widget',
                storefrontApiQuery: 'not { valid graphql',
            }) as never,
        );

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ message: 'Invalid storefront query.' });
        expect(createWidgetTemplateMock).not.toHaveBeenCalled();
    });

    it('GET /:id retrieves a single template', async () => {
        const response = await getTemplateGet('42');

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual(TEMPLATE);
        expect(getWidgetTemplateMock).toHaveBeenCalledWith(42);
    });

    it('GET /:id returns 404 for an unknown template', async () => {
        getWidgetTemplateMock.mockResolvedValue(null);

        const response = await getTemplateGet('99');

        expect(response.status).toBe(404);
    });

    it('PUT /:id does not clear template body or schema when a partial update omits them', async () => {
        const response = await updateTemplatePut('42', makeJsonRequest('PUT', { isActive: false }) as never);

        expect(response.status).toBe(200);
        expect(updateWidgetTemplateMock).toHaveBeenCalledWith(42, { isActive: false });
    });

    it('DELETE /:id removes the template and returns 204', async () => {
        const response = await deleteTemplateDel('42');

        expect(response.status).toBe(204);
        expect(deleteWidgetTemplateMock).toHaveBeenCalledWith(42);
    });
});

// ── Widget configs ────────────────────────────────────────────────────────────

describe('admin widget configs CRUD', () => {
    const CONFIG = { id: 9, name: 'Default', configJson: { color: 'blue' }, isActive: true };

    beforeEach(() => {
        getAdminSessionMock.mockResolvedValue({ storeHash: 'abc123' });
        listWidgetConfigsMock.mockResolvedValue([CONFIG]);
        createWidgetConfigMock.mockResolvedValue({ ...CONFIG, id: 10 });
        updateWidgetConfigMock.mockResolvedValue({ ...CONFIG, isActive: false });
        deleteWidgetConfigMock.mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.resetAllMocks();
    });

    it('GET / lists all configs for a template', async () => {
        const response = await listConfigsGet('42');

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual([CONFIG]);
        expect(listWidgetConfigsMock).toHaveBeenCalledWith(42);
    });

    it('POST / creates a new config', async () => {
        const response = await createConfigPost(
            '42',
            makeJsonRequest('POST', { name: 'Default', configJson: { color: 'blue' } }) as never,
        );

        expect(response.status).toBe(201);
        await expect(response.json()).resolves.toMatchObject({ id: 10, name: 'Default' });
        expect(createWidgetConfigMock).toHaveBeenCalledWith(expect.objectContaining({
            widgetTemplateId: 42,
            name: 'Default',
            configJson: { color: 'blue' },
        }));
    });

    it('POST / rejects when name is missing', async () => {
        const response = await createConfigPost(
            '42',
            makeJsonRequest('POST', { configJson: { color: 'blue' } }) as never,
        );

        expect(response.status).toBe(400);
    });

    it('POST / rejects when configJson is missing', async () => {
        const response = await createConfigPost(
            '42',
            makeJsonRequest('POST', { name: 'Default' }) as never,
        );

        expect(response.status).toBe(400);
    });

    it('PUT does not clear config JSON or optional fields when a partial update omits them', async () => {
        const response = await updateConfigPut('42', '9', makeJsonRequest('PUT', { isActive: false }) as never);

        expect(response.status).toBe(200);
        expect(updateWidgetConfigMock).toHaveBeenCalledWith(9, { isActive: false });
    });

    it('DELETE removes the config and returns 204', async () => {
        const response = await deleteConfigDel('42', '9');

        expect(response.status).toBe(204);
        expect(deleteWidgetConfigMock).toHaveBeenCalledWith(9);
    });
});
