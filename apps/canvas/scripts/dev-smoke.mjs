#!/usr/bin/env node
/**
 * Dev-environment smoke test for the deployed Canvas app.
 *
 * Reads `CANVAS_APP_URL` and `CANVAS_SESSION_COOKIE` from the environment.
 * By default it performs authenticated read checks only. Set
 * `CANVAS_SMOKE_MUTATE=1` to create a hidden BigCommerce content page and
 * publish a minimal Canvas marker through the real save endpoint.
 *
 * The session cookie is intentionally never logged.
 */

const appUrl = process.env.CANVAS_APP_URL?.replace(/\/$/, '');
const sessionCookie = process.env.CANVAS_SESSION_COOKIE;
const shouldMutate = process.env.CANVAS_SMOKE_MUTATE === '1';

if (!appUrl || !sessionCookie) {
    console.error('Missing CANVAS_APP_URL or CANVAS_SESSION_COOKIE.');
    process.exit(1);
}

const cookieHeader = `bc_app_session=${sessionCookie}`;
const results = [];

class SmokeRequestError extends Error {
    constructor(message, status, body) {
        super(message);
        this.name = 'SmokeRequestError';
        this.status = status;
        this.body = body;
    }
}

/** Performs an authenticated request against the deployed Canvas app. */
async function request(path, init = {}) {
    const url = new URL(path, appUrl);
    const response = await fetch(url, {
        ...init,
        headers: {
            cookie: cookieHeader,
            origin: appUrl,
            referer: `${appUrl}/`,
            ...(init.headers ?? {}),
        },
    });

    const text = await response.text();
    const body = text ? safeJson(text) : null;
    if (!response.ok) {
        throw new SmokeRequestError(
            `${init.method ?? 'GET'} ${path} failed with ${response.status}: ${body?.message ?? text}`,
            response.status,
            body,
        );
    }
    return body;
}

function safeJson(text) {
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

/** Runs one smoke step, records the result, and keeps independent checks going. */
async function step(label, fn, options = {}) {
    try {
        const value = await fn();
        results.push({ label, ok: true });
        console.log(`✓ ${label}`);
        return value;
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({ label, ok: false, message, required: options.required !== false });
        console.log(`✗ ${label}: ${message}`);
        if (options.required !== false) throw error;
        return null;
    }
}

function projectDataForSmokePage() {
    return {
        pages: [{
            frames: [{
                component: {
                    type: 'wrapper',
                    components: [{
                        tagName: 'section',
                        attributes: {
                            class: 'ap-smoke-test',
                            style: 'padding:48px 24px;text-align:center',
                        },
                        components: [{
                            tagName: 'h1',
                            components: [{ type: 'textnode', content: 'Canvas smoke test' }],
                        }, {
                            tagName: 'p',
                            components: [{ type: 'textnode', content: 'Automated dev validation page.' }],
                        }],
                    }],
                },
            }],
        }],
        styles: [],
    };
}

function isPageLimitError(error) {
    return error instanceof SmokeRequestError
        && error.status === 403
        && typeof error.body?.message === 'string'
        && error.body.message.includes('page limit');
}

async function publishSmokeProject(pageId, channelId, expectedRevision) {
    const compiledHtml = `
<section class="ap-smoke-test" style="padding:48px 24px;text-align:center">
  <h1>Canvas smoke test</h1>
  <p>Automated dev validation page.</p>
</section>`.trim();

    const saved = await request(`/api/projects/${pageId}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            channelId,
            projectData: projectDataForSmokePage(),
            compiledHtml,
            compiledCss: '.ap-smoke-test{font-family:Arial,sans-serif}',
            note: 'Automated dev smoke',
            qualityReport: {
                score: 100,
                grade: 'excellent',
                metrics: [],
                errors: [],
                warnings: [],
                issues: [],
                summary: { componentCount: 3, imageCount: 0, estimatedHtmlBytes: compiledHtml.length, interactiveBlockCount: 0 },
                generatedAt: new Date().toISOString(),
            },
        }),
    });

    assert(saved?.projectId, 'Save did not return expected project metadata.');
    if (typeof expectedRevision === 'number') {
        assert(saved.revision === expectedRevision, `Save returned revision ${saved.revision}, expected ${expectedRevision}.`);
    } else {
        assert(typeof saved.revision === 'number' && saved.revision > 0, 'Save did not return a positive revision.');
    }
    return saved;
}

async function main() {
    console.log(`Canvas dev smoke: ${appUrl}`);

    const channels = await step('channels loaded', async () => {
        const value = await request('/api/channels');
        assert(Array.isArray(value), 'Expected /api/channels to return an array.');
        assert(value.length > 0, 'No active/prelaunch channels returned.');
        return value;
    });
    const channel = channels[0];
    assert(typeof channel.id === 'number', 'First channel has no numeric id.');
    console.log(`  using channel ${channel.id} of ${channels.length}`);

    await step('settings loaded', async () => {
        const settings = await request('/api/settings');
        assert(settings && typeof settings === 'object', 'Expected settings object.');
    }, { required: false });

    const pages = await step('pages loaded', async () => {
        const value = await request(`/api/pages?channelId=${channel.id}`);
        assert(Array.isArray(value), 'Expected /api/pages to return an array.');
        console.log(`  pages: ${value.length}`);
        return value;
    });

    if (pages[0]) {
        await step('first page project loaded', async () => {
            const project = await request(`/api/projects/${pages[0].id}?channelId=${channel.id}`);
            assert(project && typeof project === 'object', 'Expected project load object.');
            console.log(`  state: ${project.conflict ? 'conflict' : project.noMarker ? 'no marker' : 'canvas project'}`);
        }, { required: false });
    }

    await step('media list loaded', () => request('/api/media'), { required: false });

    await step('class library loaded', () => request('/api/classes'), { required: false });

    if (!shouldMutate) {
        printSummary();
        return;
    }

    const pageName = `Canvas Smoke ${new Date().toISOString().replace(/[:.]/g, '-')}`;
    const created = await step('hidden smoke page created', async () => {
        const value = await request('/api/pages', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: pageName, channelId: channel.id }),
        });
        assert(value?.id, 'Create page did not return an id.');
        console.log(`  page id: ${value.id}`);
        return value;
    });

    let publishedPageId = created.id;

    await step('smoke page published', async () => {
        let saved;
        try {
            saved = await publishSmokeProject(created.id, channel.id, 1);
        } catch (error) {
            const reusablePage = pages.find((page) => page.canvasProject);
            if (!isPageLimitError(error) || !reusablePage) throw error;

            publishedPageId = reusablePage.id;
            console.log(`  page limit reached; reusing existing Canvas page ${publishedPageId}`);
            saved = await publishSmokeProject(publishedPageId, channel.id);
        }
        console.log(`  revision: ${saved.revision}`);
    });

    await step('smoke page reload verified', async () => {
        const reloaded = await request(`/api/projects/${publishedPageId}?channelId=${channel.id}`);
        assert(
            reloaded?.projectJsonUrl,
            `Reloaded smoke project has no projectJsonUrl. Response keys: ${Object.keys(reloaded ?? {}).join(', ') || 'none'}.`,
        );
        assert(reloaded?.latestQualityReportJson?.score === 100, 'Reloaded smoke project did not retain quality score.');
    });

    await step('page picker metadata verified', async () => {
        const pagesAfter = await request(`/api/pages?channelId=${channel.id}`);
        const row = pagesAfter.find((page) => page.id === publishedPageId);
        assert(row?.canvasProject?.currentRevision > 0, 'Page picker metadata missing for smoke page.');
    });

    printSummary();
}

main().catch((error) => {
    printSummary();
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});

function printSummary() {
    const failed = results.filter((result) => !result.ok);
    console.log(`Smoke summary: ${results.length - failed.length}/${results.length} passed`);
    for (const result of failed) {
        console.log(`- ${result.required ? 'required' : 'optional'}: ${result.label} — ${result.message}`);
    }
}
