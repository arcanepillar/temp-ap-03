/**
 * @module server/routes/target-routes
 * Canvas V2 target browser/load/publish routes. The current implementation is
 * a clean contract scaffold with in-memory fixtures; BigCommerce adapters can
 * replace the fixture functions without changing the client/editor API.
 */
import type { Hono } from 'hono';
import { getCanvasChannelAdapter } from '@/lib/channels';
import { getCanvasCustomBlockRepository } from '@/lib/custom-blocks';
import { deleteCanvasDraft, loadCanvasDraft, saveCanvasDraft } from '@/lib/drafts';
import { getCanvasMediaRepository } from '@/lib/media';
import { deleteDevMediaObject, getDevMediaObject, saveDevMediaObject } from '@/lib/media-dev-objects';
import { assemblePublishPayload } from '@/lib/publish';
import { extractMarkerChecksum, getCanvasProjectRepository } from '@/lib/project-repository';
import { getCanvasAppSettingsRepository } from '@/lib/settings';
import { getCanvasTargetAdapter, type TargetMetadataUpdate } from '@/lib/target-adapters';
import { buildPlanUsageSummary, decideTargetCreation } from '@/lib/usage';
import { CANVAS_TARGET_KINDS, TARGET_PUBLISH_DESCRIPTORS, parseTargetKind, type CanvasTargetSummary } from '@/lib/targets';
import { getCanvasTierQuotas } from '@arcane/canvas-editor';
import { checkCanvasConflict } from '@/lib/conflicts';
import { getCanvasLiveReadinessReport } from '@/lib/live-readiness';
import { getCanvasWidgetMappingRepository } from '@/lib/widget-mappings';
import { getSessionFromRequest } from './session';

/**
 * Overlays Canvas project and draft state onto raw BigCommerce target rows.
 * BigCommerce only knows the underlying entity; Canvas owns whether that
 * entity has an unpublished draft or a managed published revision.
 */
async function enrichTargetsWithCanvasState(
  targets: CanvasTargetSummary[],
  input: { channelId: number; storeHash: string },
): Promise<CanvasTargetSummary[]> {
  const repository = getCanvasProjectRepository();
  const projects = await repository.listProjects(input);
  const projectStatuses = new Map(projects.map((project) => [
    `${project.targetKind}:${project.targetRef}`,
    project.status,
  ]));

  return Promise.all(targets.map(async (target) => {
    const identity = {
      channelId: input.channelId,
      storeHash: input.storeHash,
      targetKind: target.kind,
      targetRef: target.ref,
    };
    const draft = await loadCanvasDraft(identity);
    const canvasStatus = draft ? 'draft' : projectStatuses.get(`${target.kind}:${target.ref}`);

    return canvasStatus ? { ...target, status: canvasStatus } : target;
  }));
}

/** Registers target discovery and publish endpoints for the new editor. */
export function registerTargetRoutes(app: Hono) {
  app.get('/api/channels', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const adapter = getCanvasChannelAdapter(session.accessToken);
    return context.json(await adapter.listChannels(session.storeHash));
  });

  app.get('/api/settings', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    return context.json(await getCanvasAppSettingsRepository().getSettings(session.storeHash));
  });

  app.get('/api/live-readiness', (context) => context.json(getCanvasLiveReadinessReport()));

  app.put('/api/settings', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const body = await context.req.json() as { defaultChannelId?: number | null; fonts?: unknown; themeMode?: unknown };

    return context.json(await getCanvasAppSettingsRepository().saveSettings(session.storeHash, body));
  });

  app.get('/api/plan', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const channelId = Number(context.req.query('channelId') ?? 1);
    const repository = getCanvasProjectRepository();
    const targetCounts = Object.fromEntries(await Promise.all(CANVAS_TARGET_KINDS.map(async (kind) => [
      kind,
      await repository.countProjects({
        channelId,
        storeHash: session.storeHash,
        targetKind: kind,
      }),
    ]))) as Record<typeof CANVAS_TARGET_KINDS[number], number>;
    const mediaAssets = await getCanvasMediaRepository().listAssets(session.storeHash);
    const mediaBytes = mediaAssets.reduce((total, asset) => total + asset.size, 0);

    return context.json(buildPlanUsageSummary(
      await repository.getPlanTier(session.storeHash),
      targetCounts,
      mediaBytes,
    ));
  });

  app.get('/api/targets', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const channelId = Number(context.req.query('channelId') ?? 1);
    const adapter = getCanvasTargetAdapter(session.accessToken);
    const targets = await adapter.listTargets(session.storeHash, channelId);

    return context.json(await enrichTargetsWithCanvasState(targets, {
      channelId,
      storeHash: session.storeHash,
    }));
  });

  app.get('/api/bindings', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const channelId = Number(context.req.query('channelId') ?? 1);
    const adapter = getCanvasTargetAdapter(session.accessToken);
    return context.json(await adapter.listBindingOptions(session.storeHash, channelId));
  });

  app.get('/api/custom-blocks', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const repository = getCanvasCustomBlockRepository();
    return context.json(await repository.listBlocks(session.storeHash));
  });

  app.get('/api/custom-blocks/:id', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const repository = getCanvasCustomBlockRepository();
    const block = await repository.getBlock(session.storeHash, context.req.param('id'));
    if (!block) return context.json({ message: 'Saved block not found.' }, 404);

    return context.json(block);
  });

  app.delete('/api/custom-blocks/:id', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const repository = getCanvasCustomBlockRepository();
    const deleted = await repository.deleteBlock(session.storeHash, context.req.param('id'));
    if (!deleted) return context.json({ message: 'Saved block not found.' }, 404);

    return context.json({ deleted: true });
  });

  app.post('/api/custom-blocks', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const body = await context.req.json() as {
      name?: string;
      payload: { css: string; html: string; projectData?: Record<string, unknown> };
      thumbnail?: string | null;
    };
    if (!body.payload?.html?.trim()) {
      return context.json({ message: 'A selected component is required to save a block.' }, 400);
    }

    const repository = getCanvasCustomBlockRepository();
    const block = await repository.saveBlock({
      name: body.name?.trim() || 'Saved Block',
      payload: body.payload,
      storeHash: session.storeHash,
      thumbnail: body.thumbnail ?? null,
    });

    return context.json(block);
  });

  app.get('/api/media', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const repository = getCanvasMediaRepository();
    return context.json(await repository.listAssets(session.storeHash));
  });

  app.post('/api/media/presign', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const repository = getCanvasMediaRepository();
    const body = await context.req.json() as {
      contentType?: string;
      filename?: string;
      size?: number;
    };

    try {
      const size = Number(body.size);
      const assets = await repository.listAssets(session.storeHash);
      const currentMediaBytes = assets.reduce((total, asset) => total + asset.size, 0);
      const tier = await getCanvasProjectRepository().getPlanTier(session.storeHash);
      const limit = getCanvasTierQuotas(tier).mediaBytes;
      if (currentMediaBytes + size > limit) {
        return context.json({
          currentBytes: currentMediaBytes,
          limitBytes: limit,
          message: 'Plan media quota reached.',
        }, 403);
      }

      return context.json(await repository.createUploadIntent({
        contentType: body.contentType ?? '',
        filename: body.filename ?? '',
        size,
        storeHash: session.storeHash,
      }));
    } catch (error) {
      return context.json({ message: error instanceof Error ? error.message : 'Invalid media upload request.' }, 400);
    }
  });

  app.post('/api/media/:id/complete', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const repository = getCanvasMediaRepository();
    const completed = await repository.completeUpload(session.storeHash, context.req.param('id'));
    if (!completed) return context.json({ message: 'Media asset not found.' }, 404);

    return context.json(completed);
  });

  app.put('/api/media/dev-upload/*', async (context) => {
    await getSessionFromRequest(context.req.raw);
    const key = decodeURIComponent(context.req.path.replace('/api/media/dev-upload/', ''));
    if (!key) return context.json({ message: 'Missing media object key.' }, 400);

    const body = new Uint8Array(await context.req.arrayBuffer());
    saveDevMediaObject(key, {
      body,
      contentType: context.req.header('content-type') ?? 'application/octet-stream',
    });

    return context.json({ bytes: body.byteLength, key, uploaded: true });
  });

  app.get('/api/media/dev-object/*', async (context) => {
    await getSessionFromRequest(context.req.raw);
    const key = decodeURIComponent(context.req.path.replace('/api/media/dev-object/', ''));
    const object = getDevMediaObject(key);
    if (!object) return context.json({ message: 'Media object not found.' }, 404);
    const bytes = object.body;
    const responseBody = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

    return new Response(responseBody, {
      headers: {
        'cache-control': 'private, max-age=60',
        'content-type': object.contentType,
      },
    });
  });

  app.delete('/api/media/:id', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const repository = getCanvasMediaRepository();
    const deleted = await repository.deleteAsset(session.storeHash, context.req.param('id'));
    if (!deleted) return context.json({ message: 'Media asset not found.' }, 404);
    deleteDevMediaObject(deleted.key);

    return context.json(deleted);
  });

  app.get('/api/projects/:kind/:ref', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const kind = parseTargetKind(context.req.param('kind'));
    if (!kind) return context.json({ message: 'Unknown target kind.' }, 400);

    const channelId = Number(context.req.query('channelId') ?? 1);
    const targetRef = context.req.param('ref');
    const repository = getCanvasProjectRepository();
    const targetAdapter = getCanvasTargetAdapter(session.accessToken);
    const stored = await repository.getProject({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
    });
    const draft = await loadCanvasDraft({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
    });
    const descriptor = TARGET_PUBLISH_DESCRIPTORS[kind];
    const metadata = await targetAdapter.readTargetMetadata({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
    });
    const targets = await enrichTargetsWithCanvasState(await targetAdapter.listTargets(session.storeHash, channelId), {
      channelId,
      storeHash: session.storeHash,
    });

    return context.json({
      draft: draft ? {
        key: draft.key,
        projectData: draft.payload.compiled.projectData,
        savedAt: draft.payload.savedAt,
        updatedAt: draft.updatedAt,
      } : null,
      project: stored ? {
        checksum: stored.checksum,
        projectData: stored.projectData,
        projectId: stored.projectId,
        quality: stored.latestQualityReport,
        revision: stored.currentRevision,
      } : null,
      scopeMode: descriptor.scopeMode,
      storewideWarningRequired: descriptor.scopeMode === 'storewide',
      target: targets.find((target) => target.kind === kind && target.ref === targetRef) ?? null,
      targetMetadata: metadata,
    });
  });

  app.put('/api/projects/:kind/:ref/metadata', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const kind = parseTargetKind(context.req.param('kind'));
    if (!kind) return context.json({ message: 'Unknown target kind.' }, 400);

    const channelId = Number(context.req.query('channelId') ?? 1);
    const targetRef = context.req.param('ref');
    const body = await context.req.json() as TargetMetadataUpdate;
    const adapter = getCanvasTargetAdapter(session.accessToken);

    return context.json(await adapter.writeTargetMetadata({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
    }, body));
  });

  app.get('/api/projects/:kind/:ref/revisions', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const kind = parseTargetKind(context.req.param('kind'));
    if (!kind) return context.json({ message: 'Unknown target kind.' }, 400);

    const channelId = Number(context.req.query('channelId') ?? 1);
    const repository = getCanvasProjectRepository();
    const revisions = await repository.listRevisions({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef: context.req.param('ref'),
    });

    return context.json(revisions);
  });

  app.get('/api/projects/:kind/:ref/revisions/:revision', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const kind = parseTargetKind(context.req.param('kind'));
    if (!kind) return context.json({ message: 'Unknown target kind.' }, 400);

    const revision = Number(context.req.param('revision'));
    if (!Number.isInteger(revision) || revision < 1) {
      return context.json({ message: 'Unknown revision.' }, 400);
    }

    const channelId = Number(context.req.query('channelId') ?? 1);
    const repository = getCanvasProjectRepository();
    const storedRevision = await repository.getRevision({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef: context.req.param('ref'),
    }, revision);
    if (!storedRevision) return context.json({ message: 'Revision not found.' }, 404);

    return context.json(storedRevision);
  });

  app.post('/api/projects/:kind/:ref/revisions/:revision/restore', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const kind = parseTargetKind(context.req.param('kind'));
    if (!kind) return context.json({ message: 'Unknown target kind.' }, 400);

    const revision = Number(context.req.param('revision'));
    if (!Number.isInteger(revision) || revision < 1) {
      return context.json({ message: 'Unknown revision.' }, 400);
    }

    const channelId = Number(context.req.query('channelId') ?? 1);
    const targetRef = context.req.param('ref');
    const identity = {
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
    };
    const repository = getCanvasProjectRepository();
    const storedRevision = await repository.getRevision(identity, revision);
    if (!storedRevision) return context.json({ message: 'Revision not found.' }, 404);

    const draft = await saveCanvasDraft(identity, storedRevision.compiled);

    return context.json({
      draft: {
        key: draft.key,
        projectData: draft.payload.compiled.projectData,
        savedAt: draft.payload.savedAt,
        updatedAt: draft.updatedAt,
      },
      revision: storedRevision.revision,
    });
  });

  app.post('/api/projects/:kind/:ref/draft', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const kind = parseTargetKind(context.req.param('kind'));
    if (!kind) return context.json({ message: 'Unknown target kind.' }, 400);

    const channelId = Number(context.req.query('channelId') ?? 1);
    const targetRef = context.req.param('ref');
    const body = await context.req.json() as {
      compiled: { css: string; html: string; projectData: Record<string, unknown> };
    };
    const draft = await saveCanvasDraft({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
    }, body.compiled);

    return context.json({
      key: draft.key,
      savedAt: draft.payload.savedAt,
      updatedAt: draft.updatedAt,
    });
  });

  app.delete('/api/projects/:kind/:ref/draft', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const kind = parseTargetKind(context.req.param('kind'));
    if (!kind) return context.json({ message: 'Unknown target kind.' }, 400);

    const channelId = Number(context.req.query('channelId') ?? 1);
    const targetRef = context.req.param('ref');
    const deleted = await deleteCanvasDraft({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
    });

    return context.json(deleted);
  });

  app.post('/api/projects/:kind/:ref/publish', async (context) => {
    const session = await getSessionFromRequest(context.req.raw);
    const kind = parseTargetKind(context.req.param('kind'));
    if (!kind) return context.json({ message: 'Unknown target kind.' }, 400);

    const channelId = Number(context.req.query('channelId') ?? 1);
    const targetRef = context.req.param('ref');
    const repository = getCanvasProjectRepository();
    const targetAdapter = getCanvasTargetAdapter(session.accessToken);
    const existing = await repository.getProject({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
    });
    const currentCount = await repository.countProjects({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
    });
    const planTier = await repository.getPlanTier(session.storeHash);
    const quota = decideTargetCreation(planTier, kind, currentCount);
    if (!existing && !quota.allowed) {
      return context.json({ message: 'Plan quota reached for this target type.', quota }, 403);
    }

    const body = await context.req.json() as {
      compiled: { css: string; html: string; projectData: Record<string, unknown> };
    };
    const revision = existing ? existing.currentRevision + 1 : 1;
    const projectId = existing?.projectId ?? `proj_${crypto.randomUUID()}`;
    const settings = await getCanvasAppSettingsRepository().getSettings(session.storeHash);
    let assembled;
    try {
      assembled = assemblePublishPayload({
        compiled: body.compiled,
        fonts: settings.fonts,
        projectId,
        revision,
        targetKind: kind,
      });
    } catch (error) {
      return context.json({ message: error instanceof Error ? error.message : 'Publish output failed validation.' }, 400);
    }
    if (existing) {
      const currentField = await targetAdapter.readTargetField({
        channelId,
        storeHash: session.storeHash,
        targetKind: kind,
        targetRef,
      });
      const conflict = checkCanvasConflict(currentField.fieldBody, existing.checksum);
      if (conflict.status === 'conflict') {
        return context.json({
          conflict,
          message: 'The BigCommerce target changed since the last Canvas publish. Reload before publishing.',
        }, 409);
      }
    }

    const existingWidgetMapping = kind === 'widget'
      ? await getCanvasWidgetMappingRepository().getMapping(session.storeHash, channelId, targetRef)
      : null;
    const targetWrite = await targetAdapter.writeTarget({
      channelId,
      fieldName: assembled.fieldName,
      markerHtml: assembled.markerHtml,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
      widgetMapping: existingWidgetMapping,
    });
    if (kind === 'widget' && targetWrite.widgetMapping) {
      await getCanvasWidgetMappingRepository().saveMapping({
        channelId,
        configurationUuid: targetWrite.widgetMapping.configurationUuid ?? null,
        placementUuid: targetWrite.widgetMapping.placementUuid ?? null,
        storeHash: session.storeHash,
        targetRef,
        templateUuid: targetWrite.widgetMapping.templateUuid ?? null,
      });
    }
    const stored = await repository.savePublishedProject({
      channelId,
      checksum: extractMarkerChecksum(assembled.markerHtml),
      compiled: body.compiled,
      projectId,
      quality: assembled.quality,
      scopeMode: assembled.scopeMode,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
    });
    await deleteCanvasDraft({
      channelId,
      storeHash: session.storeHash,
      targetKind: kind,
      targetRef,
    });

    return context.json({
      projectId: stored.projectId,
      quality: assembled.quality,
      r2Key: stored.r2Key,
      revision: stored.currentRevision,
      scopeMode: assembled.scopeMode,
      targetWrite,
    });
  });
}
