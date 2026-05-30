/**
 * @module server/routes/project-routes
 * Canvas page project load, save, and revision routes.
 *
 * Routes:
 *   GET  /api/projects/:pageId                            — load project for a BC page
 *   POST /api/projects/:pageId                            — save project (R2 + BC publish)
 *   GET  /api/projects/:pageId/revisions                  — list revision history
 *   POST /api/projects/:pageId/revisions/:rev/restore     — restore a past revision
 *
 * Storage model:
 *   - GrapesJS project JSON → Cloudflare R2 (presigned URL for client reads)
 *   - Rendered HTML → BigCommerce page body (Content Pages API PUT)
 *   - Metadata (revision, checksum, r2Key) → Postgres PageProject row
 *
 * Conflict detection:
 *   On load, the managed section checksum is recomputed from the live BC page body.
 *   A mismatch means something edited the page outside Canvas.
 */
import type { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@/lib/generated/prisma/client';
import { getSessionFromRequest, getStoreToken } from '@/lib/auth';
import { getPage, updatePageBody } from '@/lib/services/bigcommerce';
import {
    getPageProject,
    createPageProject,
    updatePageProjectPublished,
    appendPageRevision,
    listPageRevisions,
    getPageRevision,
    updatePageRevisionNote,
    getOrCreatePlan,
    getOrCreateStoreSettings,
    countPageProjects,
} from '@/lib/db';
import {
    parseMarker,
    buildMarker,
    computeChecksum,
    extractPublishedMarkerContent,
    isMarkerCurrent,
    spliceMarker,
} from '@/lib/marker';
import { getRevisionRetentionLimit, canManagePages } from '@/lib/services/plan-enforcer';
import { renderBigCommerceProductBlocks } from '@/lib/publish-transforms';
import { buildDesignTokenCss, normalizeDesignTokens } from '@/lib/design-tokens';
import { ANIMATION_CSS } from '@/src/client/components/editor/animations';
import { validateCompiledPublishHtml } from '@/lib/publish-quality';
import { CANVAS_PLAN_FEATURES } from '@/lib/billing/catalog';
import { logger } from '@/lib/logger';
import {
    deleteObject,
    getPresignedReadUrl,
    headObject,
    uploadJson,
} from '@/lib/r2';
import { jsonResponse, errorResponse, createHttpError, parsePositiveInteger } from '../http';

/** Runtime JS served by Cloudflare CDN — blocks emit data-ap-* attributes only. */
const RUNTIME_SCRIPT_URL = process.env.R2_PUBLIC_CDN_URL
    ? `${process.env.R2_PUBLIC_CDN_URL}/stores/shared/runtime/ap-editor-v1.js`
    : '';

/** R2 key for a project revision snapshot (private — presigned only). */
function revisionKey(storeHash: string, projectId: string, revision: number): string {
    return `stores/${storeHash}/projects/${projectId}/rev_${revision}.json`;
}

/** R2 key for the mutable autosave draft for one BC page. */
function draftKey(storeHash: string, channelId: number, pageId: number): string {
    return `stores/${storeHash}/drafts/channel_${channelId}/page_${pageId}.json`;
}

/**
 * Converts R2 cleanup failures into a short diagnostic string.
 * The full error is still logged server-side; the client only needs enough
 * context to tell support that draft cleanup, not publish itself, failed.
 */
function getDraftCleanupMessage(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;
    return String(error || 'Unknown R2 delete error');
}

/** Shortens HTML/JSON snippets so load diagnostics stay useful without flooding logs. */
function snippet(value: string, maxLength = 500): string {
    return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value;
}

/** Waits between BigCommerce read-after-write verification attempts. */
function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Refetches a page until BigCommerce returns the marker revision just written.
 * The Content Pages API can be read-after-write stale for a short window; using
 * that stale body to store Canvas's checksum causes the next publish to fail
 * conflict detection even though no external edit happened.
 */
async function fetchPersistedMarkerAfterPublish(
    accessToken: string,
    storeHash: string,
    pageId: number,
    channelId: number,
    expectedProjectId: string,
    expectedRevision: number,
) {
    const delays = [0, 250, 750, 1500];
    for (const waitMs of delays) {
        if (waitMs > 0) await delay(waitMs);
        const page = await getPage(accessToken, storeHash, pageId, channelId);
        const marker = parseMarker(page.body ?? '');
        if (
            marker?.attrs.projectId === expectedProjectId
            && marker.attrs.revision === expectedRevision
        ) {
            return marker;
        }
    }
    return null;
}

/**
 * Accepts only compact, JSON-safe quality report snapshots from the editor.
 * Component references stay client-side; the database stores publish metadata
 * for later display and trend analysis.
 */
function normalizeQualityReport(value: unknown): Prisma.InputJsonValue | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const report = value as Record<string, unknown>;
    const score = typeof report.score === 'number' && Number.isFinite(report.score)
        ? Math.max(0, Math.min(100, Math.round(report.score)))
        : undefined;
    if (score === undefined) return undefined;

    const grade = ['excellent', 'good', 'needs-work', 'blocked'].includes(String(report.grade))
        ? String(report.grade)
        : 'needs-work';

    return {
        score,
        grade,
        metrics: Array.isArray(report.metrics) ? report.metrics.slice(0, 10) as Prisma.InputJsonValue : [],
        errors: Array.isArray(report.errors) ? report.errors.slice(0, 50) as Prisma.InputJsonValue : [],
        warnings: Array.isArray(report.warnings) ? report.warnings.slice(0, 100) as Prisma.InputJsonValue : [],
        issues: Array.isArray(report.issues) ? report.issues.slice(0, 150) as Prisma.InputJsonValue : [],
        summary: report.summary && typeof report.summary === 'object' && !Array.isArray(report.summary)
            ? report.summary as Prisma.InputJsonValue
            : {},
        generatedAt: typeof report.generatedAt === 'string' ? report.generatedAt : new Date().toISOString(),
    };
}

export function registerProjectRoutes(app: Hono) {
    /**
     * Load flow:
     * 1. Fetch BC page body.
     * 2. Parse ap-editor marker — if absent, return `{ noMarker: true }`.
     * 3. Verify checksum of the managed section.
     *    Mismatch → return `{ conflict: true }` for the ConflictBanner.
     * 4. Read project JSON from R2 via presigned URL.
     * 5. Return presigned URL + metadata to client.
     */
    app.get('/api/projects/:pageId', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const pageId = parsePositiveInteger(context.req.param('pageId'), 'pageId');
            const channelId = parsePositiveInteger(
                new URL(context.req.url).searchParams.get('channelId') ?? '',
                'channelId',
            );

            const accessToken = getStoreToken(session);
            const bcPage = await getPage(accessToken, session.storeHash, pageId, channelId);
            const pageBody = bcPage.body ?? '';
            const pageBodyChecksum = computeChecksum(pageBody);
            const parsed = parseMarker(pageBody);
            logger.warn(
                {
                    bcPage: {
                        bodyLength: pageBody.length,
                        bodySnippet: snippet(pageBody),
                        id: bcPage.id,
                        isVisible: bcPage.is_visible,
                        name: bcPage.name,
                        pageBodyChecksum,
                        parsedMarker: Boolean(parsed),
                        type: bcPage.type,
                        url: bcPage.url,
                    },
                    channelId,
                    pageId,
                    storeHash: session.storeHash,
                },
                'Canvas load debug: BigCommerce page response',
            );

            if (!parsed) {
                // Brand-new page or page edited entirely in BC admin — no Canvas marker.
                const [project, draft] = await Promise.all([
                    getPageProject(session.storeHash, channelId, String(pageId)),
                    headObject(draftKey(session.storeHash, channelId, pageId)),
                ]);
                logger.warn(
                    {
                        channelId,
                        draft,
                        pageId,
                        project: project
                            ? {
                                currentRevision: project.currentRevision,
                                id: project.id,
                                lastPublishedAt: project.lastPublishedAt,
                                projectId: project.projectId,
                                r2Key: project.r2Key,
                                storedChecksum: project.checksum,
                                updatedAt: project.updatedAt,
                            }
                            : null,
                        storeHash: session.storeHash,
                    },
                    'Canvas load debug: no Canvas marker found in BigCommerce page body',
                );
                if (project) {
                    const projectObject = await headObject(project.r2Key);
                    logger.warn(
                        {
                            channelId,
                            pageId,
                            r2: {
                                exists: Boolean(projectObject),
                                key: project.r2Key,
                                lastModified: projectObject?.lastModified,
                                size: projectObject?.size,
                            },
                            storeHash: session.storeHash,
                        },
                        'Canvas load debug: no-marker page has R2 project metadata before presign',
                    );

                    return jsonResponse({
                        projectId: project.projectId,
                        revision: project.currentRevision,
                        checksum: project.checksum,
                        projectJsonUrl: await getPresignedReadUrl(project.r2Key, { expiresIn: 3600 }),
                        pageBody,
                        pageBodyChecksum,
                        loadedNoMarker: true,
                        lastPublishedAt: project.lastPublishedAt ?? null,
                        productDataStaleAt: project.productDataStaleAt ?? null,
                        latestQualityReportJson: project.latestQualityReportJson ?? null,
                        draft: draft
                            ? {
                                savedAt: draft.lastModified,
                                size: draft.size,
                                projectJsonUrl: await getPresignedReadUrl(draftKey(session.storeHash, channelId, pageId), { expiresIn: 3600 }),
                                isNewerThanPublished: project.lastPublishedAt
                                    ? draft.lastModified > project.lastPublishedAt
                                    : true,
                            }
                            : null,
                    });
                }
                return jsonResponse({
                    noMarker: true,
                    pageBody,
                    pageBodyChecksum,
                    draft: draft
                        ? {
                            savedAt: draft.lastModified,
                            size: draft.size,
                            projectJsonUrl: await getPresignedReadUrl(draftKey(session.storeHash, channelId, pageId), { expiresIn: 3600 }),
                            isNewerThanPublished: true,
                        }
                        : null,
                });
            }

            const { attrs, managedSection } = parsed;
            const publishedContent = extractPublishedMarkerContent(parsed);
            const project = await getPageProject(
                session.storeHash,
                channelId,
                String(pageId),
            );
            const checksumOk = isMarkerCurrent(parsed, project?.checksum);
            logger.warn(
                {
                    channelId,
                    marker: {
                        checksum: attrs.checksum,
                        checksumOk,
                        managedSectionLength: managedSection.length,
                        projectId: attrs.projectId,
                        revision: attrs.revision,
                    },
                    pageId,
                    project: project
                        ? {
                            currentRevision: project.currentRevision,
                            id: project.id,
                            lastPublishedAt: project.lastPublishedAt,
                            projectId: project.projectId,
                            r2Key: project.r2Key,
                            storedChecksum: project.checksum,
                            updatedAt: project.updatedAt,
                        }
                        : null,
                    publishedContent: {
                        cssLength: publishedContent.css.length,
                        htmlLength: publishedContent.html.length,
                        htmlSnippet: snippet(publishedContent.html),
                    },
                    storeHash: session.storeHash,
                },
                'Canvas load debug: marker and project metadata',
            );

            if (!checksumOk) {
                const projectJsonUrl = project
                    ? await getPresignedReadUrl(project.r2Key, { expiresIn: 3600 })
                    : undefined;

                return jsonResponse({
                    conflict: true,
                    projectId: attrs.projectId,
                    revision: attrs.revision,
                    checksum: attrs.checksum,
                    projectJsonUrl,
                    lastPublishedAt: project?.lastPublishedAt ?? null,
                    managedSection,
                    publishedHtml: publishedContent.html,
                    publishedCss: publishedContent.css,
                    pageBodyChecksum,
                });
            }

            if (!project) {
                // Marker exists but DB row missing (e.g. DB restored from old backup).
                return jsonResponse({
                    noMarker: true,
                    pageBody,
                    pageBodyChecksum,
                });
            }

            // Issue a short-lived presigned read URL — the client fetches JSON directly from R2.
            const projectObject = await headObject(project.r2Key);
            logger.warn(
                {
                    channelId,
                    pageId,
                    r2: {
                        exists: Boolean(projectObject),
                        key: project.r2Key,
                        lastModified: projectObject?.lastModified,
                        size: projectObject?.size,
                    },
                    storeHash: session.storeHash,
                },
                'Canvas load debug: R2 project object metadata before presign',
            );
            const projectJsonUrl = await getPresignedReadUrl(project.r2Key, { expiresIn: 3600 });
            const draft = await headObject(draftKey(session.storeHash, channelId, pageId));
            logger.warn(
                {
                    channelId,
                    draft,
                    pageId,
                    r2: {
                        key: project.r2Key,
                        presignedUrlIssued: true,
                    },
                    storeHash: session.storeHash,
                },
                'Canvas load debug: R2 presigned read URL issued',
            );

            return jsonResponse({
                projectId: project.projectId,
                revision: project.currentRevision,
                checksum: project.checksum,
                projectJsonUrl,
                publishedHtml: publishedContent.html,
                publishedCss: publishedContent.css,
                pageBodyChecksum,
                lastPublishedAt: project.lastPublishedAt ?? null,
                productDataStaleAt: project.productDataStaleAt ?? null,
                latestQualityReportJson: project.latestQualityReportJson ?? null,
                draft: draft
                    ? {
                        savedAt: draft.lastModified,
                        size: draft.size,
                        projectJsonUrl: await getPresignedReadUrl(draftKey(session.storeHash, channelId, pageId), { expiresIn: 3600 }),
                        isNewerThanPublished: project.lastPublishedAt
                            ? draft.lastModified > project.lastPublishedAt
                            : true,
                    }
                    : null,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Save flow:
     * 1. Validate session and resolve plan tier.
     * 2. Write project JSON to R2 at rev_{n+1} key.
     * 3. Sanitize compiled HTML per-tier allowlist.
     * 4. Build the marker + inner content, compute checksum.
     * 5. Splice the new marker into the current BC page body.
     * 6. PUT updated page body to BigCommerce Content Pages API.
     * 7. Upsert PageProject row and append PageRevision (prunes oldest if over limit).
     */
    app.post('/api/projects/:pageId', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const pageId = parsePositiveInteger(context.req.param('pageId'), 'pageId');

            const body = await context.req.json() as {
                channelId?: number;
                projectData?: unknown;    // GrapesJS getProjectData() output
                compiledHtml?: string;    // GrapesJS getHtml() output
                compiledCss?: string;     // GrapesJS getCss() output
                note?: string;            // optional merchant revision label
                qualityReport?: unknown;   // compact client-side QualityReportSnapshot
                expectedChecksum?: string;
                expectedProjectId?: string;
                expectedRevision?: number;
                loadedNoMarker?: boolean;
                expectedPageBodyChecksum?: string;
            };

            const channelId = typeof body.channelId === 'number' ? body.channelId : 0;
            if (!channelId) throw createHttpError(400, 'channelId is required');
            if (!body.projectData) throw createHttpError(400, 'projectData is required');
            if (typeof body.compiledHtml !== 'string') throw createHttpError(400, 'compiledHtml is required');
            if (typeof body.compiledCss !== 'string') throw createHttpError(400, 'compiledCss is required');
            const publishQualityErrors = validateCompiledPublishHtml(body.compiledHtml);
            if (publishQualityErrors.length > 0) {
                throw createHttpError(400, publishQualityErrors[0]?.message ?? 'Fix publish checklist errors before saving.');
            }

            const plan = await getOrCreatePlan(session.storeHash);
            const qualityReport = normalizeQualityReport(body.qualityReport);

            // Look up existing project to determine next revision.
            const existing = await getPageProject(session.storeHash, channelId, String(pageId));
            const nextRevision = existing ? existing.currentRevision + 1 : 1;

            // Enforce per-tier page limit on the first save for this page.
            // Re-saves of existing pages are always allowed — only the initial
            // creation of a new project row counts against the limit.
            if (!existing) {
                const pageCount = await countPageProjects(session.storeHash);
                if (!canManagePages(plan.tier, pageCount)) {
                    const limit = CANVAS_PLAN_FEATURES[plan.tier as keyof typeof CANVAS_PLAN_FEATURES]?.maxPages ?? 1;
                    throw createHttpError(
                        403,
                        `You have reached the ${limit}-page limit on the ${plan.tier} plan. Upgrade to edit more pages.`,
                    );
                }
            }

            const accessToken = getStoreToken(session);
            const bcPage = await getPage(accessToken, session.storeHash, pageId, channelId);
            const liveMarker = parseMarker(bcPage.body ?? '');

            if (existing) {
                const expectedProjectId = body.expectedProjectId ?? existing.projectId;
                const expectedRevision = body.expectedRevision ?? existing.currentRevision;
                const expectedChecksum = body.expectedChecksum ?? existing.checksum;
                const liveChecksumOk = liveMarker ? isMarkerCurrent(liveMarker, expectedChecksum) : false;
                const loadedBodyStillCurrent = typeof body.expectedPageBodyChecksum === 'string'
                    && computeChecksum(bcPage.body ?? '') === body.expectedPageBodyChecksum;
                const canRecaptureNoMarkerPage = !liveMarker
                    && body.loadedNoMarker === true
                    && (
                        loadedBodyStillCurrent
                        || (
                            expectedProjectId === existing.projectId
                            && expectedRevision === existing.currentRevision
                            && expectedChecksum === existing.checksum
                        )
                    );
                const markerMetadataMatches = liveMarker
                    ? liveMarker.attrs.projectId === expectedProjectId
                        && liveMarker.attrs.revision === expectedRevision
                        && liveChecksumOk
                    : canRecaptureNoMarkerPage;

                if (
                    !markerMetadataMatches
                    && !loadedBodyStillCurrent
                ) {
                    logger.warn(
                        {
                            channelId,
                            expected: {
                                checksum: expectedChecksum,
                                pageBodyChecksum: body.expectedPageBodyChecksum,
                                projectId: expectedProjectId,
                                revision: expectedRevision,
                            },
                            existing: {
                                checksum: existing.checksum,
                                projectId: existing.projectId,
                                revision: existing.currentRevision,
                            },
                            live: liveMarker
                                ? {
                                    checksum: liveMarker.attrs.checksum,
                                    computedChecksum: computeChecksum(liveMarker.managedSection),
                                    projectId: liveMarker.attrs.projectId,
                                    revision: liveMarker.attrs.revision,
                                }
                                : null,
                            loadedBodyStillCurrent,
                            loadedNoMarker: body.loadedNoMarker,
                            liveChecksumOk,
                            markerMetadataMatches,
                            pageId,
                            storeHash: session.storeHash,
                        },
                        'Canvas publish conflict: live page did not match loaded publish expectation',
                    );
                    throw createHttpError(409, 'This page changed outside Canvas. Reload the editor before saving.');
                }
            } else if (liveMarker) {
                throw createHttpError(409, 'This page already contains Canvas content. Reload the editor before saving.');
            }

            // Sanitize HTML server-side and then resolve BC product placeholders.
            const { sanitizeCss, sanitizeHtml } = await import('@/lib/sanitize');
            const safeHtml = sanitizeHtml(body.compiledHtml, plan.tier);
            const settings = await getOrCreateStoreSettings(session.storeHash);
            const designTokenCss = buildDesignTokenCss(
                normalizeDesignTokens(settings.designTokensJson, settings.brandColor, settings.brandFont),
            );
            const safeCss = sanitizeCss(`${designTokenCss}\n${ANIMATION_CSS}\n${body.compiledCss}`);
            const publishHtml = await renderBigCommerceProductBlocks(safeHtml, accessToken, session.storeHash);

            const projectId = existing?.projectId ?? `proj_${randomUUID()}`;
            const finalRevKey = revisionKey(session.storeHash, projectId, nextRevision);

            await uploadJson(finalRevKey, body.projectData);

            // Build the marker with final projectId and revision.
            // Free tier always includes the "Built with Canvas" badge.
            const marker = buildMarker({
                projectId,
                revision: nextRevision,
                compiledHtml: publishHtml,
                compiledCss: safeCss,
                runtimeScriptUrl: RUNTIME_SCRIPT_URL,
                includeBadge: plan.tier === 'free',
            });

            // Fetch current page body and splice in the new marker.
            const newPageBody = liveMarker ? spliceMarker(bcPage.body ?? '', marker) : marker;

            await updatePageBody(accessToken, session.storeHash, pageId, newPageBody, channelId);

            const parsedMarker = parseMarker(marker);
            const persistedMarker = await fetchPersistedMarkerAfterPublish(
                accessToken,
                session.storeHash,
                pageId,
                channelId,
                projectId,
                nextRevision,
            );
            if (!persistedMarker) {
                logger.warn(
                    { storeHash: session.storeHash, channelId, pageId, projectId, revision: nextRevision },
                    'Canvas publish debug: BigCommerce did not return the newly written marker before checksum fallback',
                );
            }
            const checksum = persistedMarker
                ? computeChecksum(persistedMarker.managedSection)
                : parsedMarker?.attrs.checksum ?? '';

            const row = existing
                ? await updatePageProjectPublished({
                    id: existing.id,
                    revision: nextRevision,
                    r2Key: finalRevKey,
                    checksum,
                    latestQualityReportJson: qualityReport,
                })
                : await createPageProject({
                    storeHash: session.storeHash,
                    channelId,
                    bcPageId: String(pageId),
                    projectId,
                    revision: nextRevision,
                    r2Key: finalRevKey,
                    checksum,
                    latestQualityReportJson: qualityReport,
                });

            // Append revision record. Retention limit of 0 (Free tier) skips creation.
            const retentionLimit = getRevisionRetentionLimit(plan.tier);
            await appendPageRevision(
                row.projectId,
                nextRevision,
                finalRevKey,
                retentionLimit,
                typeof body.note === 'string' ? body.note : undefined,
            );

            let draftCleanupError: string | null = null;
            try {
                await deleteObject(draftKey(session.storeHash, channelId, pageId));
            } catch (error) {
                draftCleanupError = getDraftCleanupMessage(error);
                logger.error(
                    { storeHash: session.storeHash, channelId, pageId },
                    `Failed to delete Canvas autosave draft after publish: ${draftCleanupError}`,
                );
            }

            return jsonResponse({
                projectId: row.projectId,
                revision: nextRevision,
                checksum,
                savedAt: new Date().toISOString(),
                draftCleanupError,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Returns a presigned URL for the current autosave draft, if one exists. */
    app.get('/api/projects/:pageId/draft', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const pageId = parsePositiveInteger(context.req.param('pageId'), 'pageId');
            const channelId = parsePositiveInteger(
                new URL(context.req.url).searchParams.get('channelId') ?? '',
                'channelId',
            );

            const key = draftKey(session.storeHash, channelId, pageId);
            const draft = await headObject(key);
            if (!draft) return jsonResponse({ draft: null });

            return jsonResponse({
                draft: {
                    projectJsonUrl: await getPresignedReadUrl(key, { expiresIn: 3600 }),
                    savedAt: draft.lastModified,
                    size: draft.size,
                },
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Writes the current editor project JSON as a mutable autosave draft. */
    app.put('/api/projects/:pageId/draft', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const pageId = parsePositiveInteger(context.req.param('pageId'), 'pageId');
            const body = await context.req.json() as {
                channelId?: number;
                projectData?: unknown;
            };
            const channelId = typeof body.channelId === 'number' ? body.channelId : 0;
            if (!channelId) throw createHttpError(400, 'channelId is required');
            if (!body.projectData) throw createHttpError(400, 'projectData is required');

            const savedAt = new Date().toISOString();
            await uploadJson(draftKey(session.storeHash, channelId, pageId), {
                projectData: body.projectData,
                savedAt,
            });

            return jsonResponse({ savedAt });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Deletes the mutable autosave draft for a page. */
    app.delete('/api/projects/:pageId/draft', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const pageId = parsePositiveInteger(context.req.param('pageId'), 'pageId');
            const channelId = parsePositiveInteger(
                new URL(context.req.url).searchParams.get('channelId') ?? '',
                'channelId',
            );

            try {
                await deleteObject(draftKey(session.storeHash, channelId, pageId));
            } catch (error) {
                const message = getDraftCleanupMessage(error);
                logger.error(
                    { storeHash: session.storeHash, channelId, pageId },
                    `Failed to delete Canvas autosave draft on request: ${message}`,
                );
                return jsonResponse({ message: `Failed to clear autosave draft: ${message}` }, 500);
            }
            return new Response(null, { status: 204 });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Lists the revision history for a project, newest-first. */
    app.get('/api/projects/:pageId/revisions', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const pageId = parsePositiveInteger(context.req.param('pageId'), 'pageId');
            const channelId = parsePositiveInteger(
                new URL(context.req.url).searchParams.get('channelId') ?? '',
                'channelId',
            );

            const project = await getPageProject(
                session.storeHash,
                channelId,
                String(pageId),
            );
            if (!project) return jsonResponse([]);

            const revisions = await listPageRevisions(project.projectId);
            return jsonResponse(revisions);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Restores a past revision: returns a presigned R2 URL for the snapshot.
     * The client loads the JSON into GrapesJS; the merchant must hit Save to publish.
     */
    /**
     * Updates the merchant-visible label (note) on a past revision.
     * Does not change the saved project JSON or published BC content — label only.
     */
    app.patch('/api/projects/:pageId/revisions/:rev', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const pageId = parsePositiveInteger(context.req.param('pageId'), 'pageId');
            const revNum = parsePositiveInteger(context.req.param('rev'), 'rev');
            const body = await context.req.json() as { channelId?: number; note?: string };
            const channelId = typeof body.channelId === 'number' ? body.channelId : 0;
            if (!channelId) throw createHttpError(400, 'channelId is required');

            const project = await getPageProject(session.storeHash, channelId, String(pageId));
            if (!project) throw createHttpError(404, 'Project not found');

            const updated = await updatePageRevisionNote(
                project.projectId,
                revNum,
                typeof body.note === 'string' ? body.note : '',
            );
            if (!updated) throw createHttpError(404, `Revision ${revNum} not found`);

            return jsonResponse({ revision: revNum, note: updated.note });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/projects/:pageId/revisions/:rev/restore', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const pageId = parsePositiveInteger(context.req.param('pageId'), 'pageId');
            const revNum = parsePositiveInteger(context.req.param('rev'), 'rev');
            const body = await context.req.json() as { channelId?: number };
            const channelId = typeof body.channelId === 'number' ? body.channelId : 0;
            if (!channelId) throw createHttpError(400, 'channelId is required');

            const project = await getPageProject(
                session.storeHash,
                channelId,
                String(pageId),
            );
            if (!project) throw createHttpError(404, 'Project not found');

            const revision = await getPageRevision(project.projectId, revNum);
            if (!revision) throw createHttpError(404, `Revision ${revNum} not found`);

            const projectJsonUrl = await getPresignedReadUrl(revision.r2Key, { expiresIn: 3600 });

            return jsonResponse({
                revision: revNum,
                projectJsonUrl,
                publishedAt: revision.publishedAt,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
