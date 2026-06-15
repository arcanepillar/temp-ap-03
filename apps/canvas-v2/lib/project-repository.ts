/**
 * @module project-repository
 * Persistence boundary for Canvas V2 projects. Project metadata is relational,
 * while GrapesJS JSON remains object-storage payload data so future R2 wiring
 * does not alter route contracts.
 */
import type { CanvasCompiledOutput, CanvasQualitySnapshot, CanvasScopeMode } from '@arcane/canvas-editor';
import { getCanvasTierQuotas } from '@arcane/canvas-editor';
import { Prisma, type CanvasProject, type PrismaClient } from '@/lib/generated/prisma/client';
import { getCanvasObjectStorage, type CanvasObjectStorage } from './object-storage';
import { getOrCreateCanvasPlan } from './plans';
import { getOptionalPrismaClient } from './prisma';
import { projectRevisionKey } from './r2-keys';
import type { CanvasTargetKind } from './targets';

export interface ProjectIdentity {
  channelId: number;
  storeHash: string;
  targetKind: CanvasTargetKind;
  targetRef: string;
}

export interface StoredCanvasProject extends ProjectIdentity {
  checksum: string;
  currentRevision: number;
  latestQualityReport: CanvasQualitySnapshot;
  projectData: Record<string, unknown>;
  projectId: string;
  r2Key: string;
  scopeMode: CanvasScopeMode;
  status: 'draft' | 'published';
}

export interface CanvasRevisionSummary {
  publishedAt: string;
  revision: number;
  r2Key: string;
}

export interface CanvasRevisionDetail extends CanvasRevisionSummary {
  compiled: CanvasCompiledOutput;
}

export interface PersistPublishedProjectInput extends ProjectIdentity {
  checksum: string;
  compiled: CanvasCompiledOutput;
  projectId?: string;
  quality: CanvasQualitySnapshot;
  scopeMode: CanvasScopeMode;
}

export interface CanvasProjectRepository {
  countProjects(input: Omit<ProjectIdentity, 'targetRef'>): Promise<number>;
  getPlanTier(storeHash: string): Promise<string>;
  getProject(input: ProjectIdentity): Promise<StoredCanvasProject | null>;
  getRevision(input: ProjectIdentity, revision: number): Promise<CanvasRevisionDetail | null>;
  listProjects(input: Pick<ProjectIdentity, 'channelId' | 'storeHash'>): Promise<StoredCanvasProject[]>;
  listRevisions(input: ProjectIdentity): Promise<CanvasRevisionSummary[]>;
  savePublishedProject(input: PersistPublishedProjectInput): Promise<StoredCanvasProject>;
}

const memoryProjects = new Map<string, StoredCanvasProject>();
const memoryRevisions = new Map<string, CanvasRevisionSummary[]>();
let memoryRepository: MemoryCanvasProjectRepository | null = null;
let prismaRepository: PrismaCanvasProjectRepository | null = null;

/** Builds the stable identity key used by the memory adapter. */
function projectKey(input: ProjectIdentity): string {
  return `${input.storeHash}:${input.channelId}:${input.targetKind}:${input.targetRef}`;
}

/** Creates the next project UUID for records not yet represented in storage. */
function createProjectId(): string {
  return `proj_${crypto.randomUUID()}`;
}

/** Extracts the checksum from Canvas marker output without parsing BC HTML. */
export function extractMarkerChecksum(markerHtml: string): string {
  return markerHtml.match(/checksum="([^"]+)"/)?.[1] ?? '';
}

/**
 * In-memory adapter for tests and fixture development. It intentionally mirrors
 * the relational adapter behavior, including revision increments and R2 keys.
 */
export class MemoryCanvasProjectRepository implements CanvasProjectRepository {
  private readonly projects = memoryProjects;

  constructor(private readonly storage: CanvasObjectStorage = getCanvasObjectStorage()) {}

  async countProjects(input: Omit<ProjectIdentity, 'targetRef'>): Promise<number> {
    const prefix = `${input.storeHash}:${input.channelId}:${input.targetKind}:`;
    return [...this.projects.keys()].filter((key) => key.startsWith(prefix)).length;
  }

  async getPlanTier(_storeHash: string): Promise<string> {
    return (await getOrCreateCanvasPlan(_storeHash)).tier;
  }

  async getProject(input: ProjectIdentity): Promise<StoredCanvasProject | null> {
    return this.projects.get(projectKey(input)) ?? null;
  }

  async getRevision(input: ProjectIdentity, revision: number): Promise<CanvasRevisionDetail | null> {
    const summary = (await this.listRevisions(input)).find((item) => item.revision === revision);
    if (!summary) return null;

    const stored = await this.storage.getJson<CanvasCompiledOutput>(summary.r2Key);
    if (!stored) return null;

    return { ...summary, compiled: stored.value };
  }

  async listProjects(input: Pick<ProjectIdentity, 'channelId' | 'storeHash'>): Promise<StoredCanvasProject[]> {
    const prefix = `${input.storeHash}:${input.channelId}:`;
    return [...this.projects.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([, project]) => project);
  }

  async listRevisions(input: ProjectIdentity): Promise<CanvasRevisionSummary[]> {
    return memoryRevisions.get(projectKey(input)) ?? [];
  }

  async savePublishedProject(input: PersistPublishedProjectInput): Promise<StoredCanvasProject> {
    const existing = await this.getProject(input);
    const currentRevision = existing ? existing.currentRevision + 1 : 1;
    const projectId = existing?.projectId ?? input.projectId ?? createProjectId();
    const r2Key = projectRevisionKey({
      channelId: input.channelId,
      kind: input.targetKind,
      revision: currentRevision,
      storeHash: input.storeHash,
      targetRef: input.targetRef,
    });
    const stored: StoredCanvasProject = {
      ...input,
      currentRevision,
      latestQualityReport: input.quality,
      projectData: input.compiled.projectData,
      projectId,
      r2Key,
      status: 'published',
    };

    await this.storage.putJson(r2Key, input.compiled);
    this.projects.set(projectKey(input), stored);
    memoryRevisions.set(projectKey(input), [
      { publishedAt: new Date().toISOString(), revision: currentRevision, r2Key },
      ...memoryRevisions.get(projectKey(input)) ?? [],
    ]);
    await this.pruneOldRevisions(input);
    return stored;
  }

  /** Applies the plan's revision retention limit while keeping the current revision. */
  private async pruneOldRevisions(input: ProjectIdentity): Promise<void> {
    const key = projectKey(input);
    const retentionLimit = getCanvasTierQuotas(await this.getPlanTier(input.storeHash)).revisions + 1;
    const revisions = memoryRevisions.get(key) ?? [];
    const retained = revisions.slice(0, retentionLimit);
    const pruned = revisions.slice(retentionLimit);

    await Promise.all(pruned.map((revision) => this.storage.deleteObject(revision.r2Key)));
    memoryRevisions.set(key, retained);
  }
}

/**
 * Prisma adapter for deployed environments. It persists project and revision
 * metadata while keeping JSON payload writes isolated for the future R2 adapter.
 */
export class PrismaCanvasProjectRepository implements CanvasProjectRepository {
  constructor(private readonly prisma: PrismaClient, private readonly storage: CanvasObjectStorage = getCanvasObjectStorage()) {}

  async countProjects(input: Omit<ProjectIdentity, 'targetRef'>): Promise<number> {
    return this.prisma.canvasProject.count({
      where: {
        channelId: input.channelId,
        storeHash: input.storeHash,
        targetKind: input.targetKind,
      },
    });
  }

  async getPlanTier(storeHash: string): Promise<string> {
    const plan = await this.prisma.plan.findUnique({ where: { storeHash } });
    return plan?.tier ?? 'free';
  }

  async getProject(input: ProjectIdentity): Promise<StoredCanvasProject | null> {
    const project = await this.prisma.canvasProject.findUnique({
      where: {
        storeHash_channelId_targetKind_targetRef: {
          channelId: input.channelId,
          storeHash: input.storeHash,
          targetKind: input.targetKind,
          targetRef: input.targetRef,
        },
      },
    });
    if (!project) return null;

    return this.toStoredProject(project);
  }

  async getRevision(input: ProjectIdentity, revision: number): Promise<CanvasRevisionDetail | null> {
    const project = await this.prisma.canvasProject.findUnique({
      select: { projectId: true },
      where: {
        storeHash_channelId_targetKind_targetRef: {
          channelId: input.channelId,
          storeHash: input.storeHash,
          targetKind: input.targetKind,
          targetRef: input.targetRef,
        },
      },
    });
    if (!project) return null;

    const storedRevision = await this.prisma.canvasRevision.findUnique({
      where: {
        projectId_revision: {
          projectId: project.projectId,
          revision,
        },
      },
    });
    if (!storedRevision) return null;

    const compiled = await this.storage.getJson<CanvasCompiledOutput>(storedRevision.r2Key);
    if (!compiled) return null;

    return {
      compiled: compiled.value,
      publishedAt: storedRevision.publishedAt.toISOString(),
      revision: storedRevision.revision,
      r2Key: storedRevision.r2Key,
    };
  }

  async listProjects(input: Pick<ProjectIdentity, 'channelId' | 'storeHash'>): Promise<StoredCanvasProject[]> {
    const projects = await this.prisma.canvasProject.findMany({
      orderBy: [
        { targetKind: 'asc' },
        { targetRef: 'asc' },
      ],
      where: {
        channelId: input.channelId,
        storeHash: input.storeHash,
      },
    });

    return Promise.all(projects.map((project) => this.toStoredProject(project)));
  }

  async listRevisions(input: ProjectIdentity): Promise<CanvasRevisionSummary[]> {
    const project = await this.prisma.canvasProject.findUnique({
      select: { projectId: true },
      where: {
        storeHash_channelId_targetKind_targetRef: {
          channelId: input.channelId,
          storeHash: input.storeHash,
          targetKind: input.targetKind,
          targetRef: input.targetRef,
        },
      },
    });
    if (!project) return [];

    const revisions = await this.prisma.canvasRevision.findMany({
      orderBy: { revision: 'desc' },
      where: { projectId: project.projectId },
    });

    return revisions.map((revision) => ({
      publishedAt: revision.publishedAt.toISOString(),
      revision: revision.revision,
      r2Key: revision.r2Key,
    }));
  }

  async savePublishedProject(input: PersistPublishedProjectInput): Promise<StoredCanvasProject> {
    await this.ensureStore(input.storeHash);
    const existing = await this.getProject(input);
    const currentRevision = existing ? existing.currentRevision + 1 : 1;
    const projectId = existing?.projectId ?? input.projectId ?? createProjectId();
    const r2Key = projectRevisionKey({
      channelId: input.channelId,
      kind: input.targetKind,
      revision: currentRevision,
      storeHash: input.storeHash,
      targetRef: input.targetRef,
    });

    await this.storage.putJson(r2Key, input.compiled);

    const project = await this.prisma.canvasProject.upsert({
      create: {
        channelId: input.channelId,
        checksum: input.checksum,
        currentRevision,
        latestQualityReportJson: input.quality as unknown as Prisma.InputJsonValue,
        projectId,
        r2Key,
        scopeMode: input.scopeMode,
        status: 'published',
        storeHash: input.storeHash,
        targetKind: input.targetKind,
        targetRef: input.targetRef,
        lastPublishedAt: new Date(),
      },
      update: {
        checksum: input.checksum,
        currentRevision,
        latestQualityReportJson: input.quality as unknown as Prisma.InputJsonValue,
        r2Key,
        scopeMode: input.scopeMode,
        status: 'published',
        lastPublishedAt: new Date(),
      },
      where: {
        storeHash_channelId_targetKind_targetRef: {
          channelId: input.channelId,
          storeHash: input.storeHash,
          targetKind: input.targetKind,
          targetRef: input.targetRef,
        },
      },
    });

    await this.prisma.canvasRevision.upsert({
      create: {
        projectId,
        revision: currentRevision,
        r2Key,
      },
      update: {
        r2Key,
      },
      where: {
        projectId_revision: {
          projectId,
          revision: currentRevision,
        },
      },
    });
    await this.pruneOldRevisions(input, projectId);

    return this.toStoredProject(project, input.compiled.projectData);
  }

  /** Ensures scaffold publishes have the parent rows needed by FK constraints. */
  private async ensureStore(storeHash: string): Promise<void> {
    await this.prisma.store.upsert({
      create: { storeHash },
      update: {},
      where: { storeHash },
    });
  }

  /** Deletes revision metadata and object payloads beyond the active plan retention. */
  private async pruneOldRevisions(input: ProjectIdentity, projectId: string): Promise<void> {
    const retentionLimit = getCanvasTierQuotas(await this.getPlanTier(input.storeHash)).revisions + 1;
    const oldRevisions = await this.prisma.canvasRevision.findMany({
      orderBy: { revision: 'desc' },
      skip: retentionLimit,
      where: { projectId },
    });
    if (oldRevisions.length === 0) return;

    await this.prisma.canvasRevision.deleteMany({
      where: { id: { in: oldRevisions.map((revision) => revision.id) } },
    });
    await Promise.all(oldRevisions.map((revision) => this.storage.deleteObject(revision.r2Key)));
  }


  /** Converts Prisma rows into the stable repository contract used by routes. */
  private async toStoredProject(project: CanvasProject, projectData?: Record<string, unknown>): Promise<StoredCanvasProject> {
    const storedProjectData = projectData ?? (await this.storage.getJson<CanvasCompiledOutput>(project.r2Key))?.value.projectData ?? {};

    return {
      channelId: project.channelId,
      checksum: project.checksum,
      currentRevision: project.currentRevision,
      latestQualityReport: project.latestQualityReportJson as unknown as CanvasQualitySnapshot,
      projectData: storedProjectData,
      projectId: project.projectId,
      r2Key: project.r2Key,
      scopeMode: project.scopeMode as CanvasScopeMode,
      status: project.status as 'draft' | 'published',
      storeHash: project.storeHash,
      targetKind: project.targetKind as CanvasTargetKind,
      targetRef: project.targetRef,
    };
  }
}

/** Returns the active project repository for the current runtime. */
export function getCanvasProjectRepository(): CanvasProjectRepository {
  const prisma = getOptionalPrismaClient();
  if (prisma) {
    prismaRepository ??= new PrismaCanvasProjectRepository(prisma);
    return prismaRepository;
  }

  memoryRepository ??= new MemoryCanvasProjectRepository();
  return memoryRepository;
}
