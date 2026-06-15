/**
 * @module custom-blocks
 * Saved block persistence for Canvas V2. Metadata is queryable in the app DB;
 * the actual editor/component payload lives in object storage to match project
 * revisions and keep relational rows small.
 */
import type { PrismaClient } from '@/lib/generated/prisma/client';
import { getCanvasObjectStorage, type CanvasObjectStorage } from './object-storage';
import { getOptionalPrismaClient } from './prisma';
import { customBlockKey } from './r2-keys';

export interface CanvasCustomBlockPayload {
  css: string;
  html: string;
  projectData?: Record<string, unknown>;
}

export interface CanvasCustomBlockSummary {
  createdAt: string;
  id: string;
  name: string;
  r2Key: string;
  thumbnail: string | null;
}

export interface CanvasCustomBlockDetail {
  payload: CanvasCustomBlockPayload;
  summary: CanvasCustomBlockSummary;
}

export interface SaveCanvasCustomBlockInput {
  name: string;
  payload: CanvasCustomBlockPayload;
  storeHash: string;
  thumbnail?: string | null;
}

export interface CanvasCustomBlockRepository {
  deleteBlock(storeHash: string, id: string): Promise<boolean>;
  getBlock(storeHash: string, id: string): Promise<CanvasCustomBlockDetail | null>;
  listBlocks(storeHash: string): Promise<CanvasCustomBlockSummary[]>;
  saveBlock(input: SaveCanvasCustomBlockInput): Promise<CanvasCustomBlockSummary>;
}

const memoryBlocks = new Map<string, CanvasCustomBlockSummary[]>();
let memoryRepository: MemoryCanvasCustomBlockRepository | null = null;
let prismaRepository: PrismaCanvasCustomBlockRepository | null = null;

/** Creates a stable object identifier before either adapter writes metadata. */
function createBlockObjectId(): string {
  return `block_${crypto.randomUUID()}`;
}

/** In-memory saved-block adapter for local scaffold behavior and route tests. */
export class MemoryCanvasCustomBlockRepository implements CanvasCustomBlockRepository {
  constructor(private readonly storage: CanvasObjectStorage = getCanvasObjectStorage()) {}

  /** Deletes saved-block metadata and its object payload for local/test stores. */
  async deleteBlock(storeHash: string, id: string): Promise<boolean> {
    const blocks = memoryBlocks.get(storeHash) ?? [];
    const block = blocks.find((item) => item.id === id);
    if (!block) return false;

    await this.storage.deleteObject(block.r2Key);
    memoryBlocks.set(storeHash, blocks.filter((item) => item.id !== id));
    return true;
  }

  async getBlock(storeHash: string, id: string): Promise<CanvasCustomBlockDetail | null> {
    const summary = (memoryBlocks.get(storeHash) ?? []).find((block) => block.id === id);
    if (!summary) return null;

    const payload = await this.storage.getJson<CanvasCustomBlockPayload>(summary.r2Key);
    if (!payload) return null;

    return { payload: payload.value, summary };
  }

  async listBlocks(storeHash: string): Promise<CanvasCustomBlockSummary[]> {
    return memoryBlocks.get(storeHash) ?? [];
  }

  async saveBlock(input: SaveCanvasCustomBlockInput): Promise<CanvasCustomBlockSummary> {
    const objectId = createBlockObjectId();
    const r2Key = customBlockKey(input.storeHash, objectId);
    await this.storage.putJson(r2Key, input.payload);

    const block: CanvasCustomBlockSummary = {
      createdAt: new Date().toISOString(),
      id: objectId,
      name: input.name,
      r2Key,
      thumbnail: input.thumbnail ?? null,
    };
    memoryBlocks.set(input.storeHash, [block, ...memoryBlocks.get(input.storeHash) ?? []]);
    return block;
  }
}

/** Prisma-backed saved-block adapter for deployed Canvas V2 instances. */
export class PrismaCanvasCustomBlockRepository implements CanvasCustomBlockRepository {
  constructor(private readonly prisma: PrismaClient, private readonly storage: CanvasObjectStorage = getCanvasObjectStorage()) {}

  /** Deletes saved-block metadata and object payload without exposing cross-store IDs. */
  async deleteBlock(storeHash: string, id: string): Promise<boolean> {
    const numericId = Number(id);
    if (!Number.isInteger(numericId)) return false;

    const block = await this.prisma.canvasCustomBlock.findFirst({
      where: { id: numericId, storeHash },
    });
    if (!block) return false;

    await this.prisma.canvasCustomBlock.delete({
      where: { id: block.id },
    });
    await this.storage.deleteObject(block.r2Key);
    return true;
  }

  async getBlock(storeHash: string, id: string): Promise<CanvasCustomBlockDetail | null> {
    const numericId = Number(id);
    if (!Number.isInteger(numericId)) return null;

    const block = await this.prisma.canvasCustomBlock.findFirst({
      where: { id: numericId, storeHash },
    });
    if (!block) return null;

    const payload = await this.storage.getJson<CanvasCustomBlockPayload>(block.r2Key);
    if (!payload) return null;

    return {
      payload: payload.value,
      summary: {
        createdAt: block.createdAt.toISOString(),
        id: String(block.id),
        name: block.name,
        r2Key: block.r2Key,
        thumbnail: block.thumbnail,
      },
    };
  }

  async listBlocks(storeHash: string): Promise<CanvasCustomBlockSummary[]> {
    const blocks = await this.prisma.canvasCustomBlock.findMany({
      orderBy: { createdAt: 'desc' },
      where: { storeHash },
    });

    return blocks.map((block) => ({
      createdAt: block.createdAt.toISOString(),
      id: String(block.id),
      name: block.name,
      r2Key: block.r2Key,
      thumbnail: block.thumbnail,
    }));
  }

  async saveBlock(input: SaveCanvasCustomBlockInput): Promise<CanvasCustomBlockSummary> {
    await this.ensureStore(input.storeHash);
    const objectId = createBlockObjectId();
    const r2Key = customBlockKey(input.storeHash, objectId);
    await this.storage.putJson(r2Key, input.payload);

    const block = await this.prisma.canvasCustomBlock.create({
      data: {
        name: input.name,
        r2Key,
        storeHash: input.storeHash,
        thumbnail: input.thumbnail ?? null,
      },
    });

    return {
      createdAt: block.createdAt.toISOString(),
      id: String(block.id),
      name: block.name,
      r2Key: block.r2Key,
      thumbnail: block.thumbnail,
    };
  }

  /** Ensures custom-block metadata can satisfy store foreign keys in dev. */
  private async ensureStore(storeHash: string): Promise<void> {
    await this.prisma.store.upsert({
      create: { storeHash },
      update: {},
      where: { storeHash },
    });
  }
}

/** Returns the custom block repository for the current runtime. */
export function getCanvasCustomBlockRepository(): CanvasCustomBlockRepository {
  const prisma = getOptionalPrismaClient();
  if (prisma) {
    prismaRepository ??= new PrismaCanvasCustomBlockRepository(prisma);
    return prismaRepository;
  }

  memoryRepository ??= new MemoryCanvasCustomBlockRepository();
  return memoryRepository;
}
