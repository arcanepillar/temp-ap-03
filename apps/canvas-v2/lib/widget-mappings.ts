/**
 * @module widget-mappings
 * Persistence boundary for BigCommerce widget resources created by Canvas V2.
 * Template, widget/configuration, and placement UUIDs are tracked locally so
 * future publishes can update existing BC resources instead of leaking copies.
 */
import type { PrismaClient } from '@/lib/generated/prisma/client';
import { getOptionalPrismaClient } from './prisma';

export interface CanvasWidgetMappingRecord {
  channelId: number;
  configurationUuid: string | null;
  placementUuid: string | null;
  storeHash: string;
  targetRef: string;
  templateUuid: string | null;
}

export type SaveCanvasWidgetMappingInput = CanvasWidgetMappingRecord;

export interface CanvasWidgetMappingRepository {
  getMapping(storeHash: string, channelId: number, targetRef: string): Promise<CanvasWidgetMappingRecord | null>;
  saveMapping(input: SaveCanvasWidgetMappingInput): Promise<CanvasWidgetMappingRecord>;
}

const memoryMappings = new Map<string, CanvasWidgetMappingRecord>();
let memoryRepository: MemoryCanvasWidgetMappingRepository | null = null;
let prismaRepository: PrismaCanvasWidgetMappingRepository | null = null;

/** Stable key for one store/channel/widget target mapping. */
function mappingKey(storeHash: string, channelId: number, targetRef: string): string {
  return `${storeHash}:${channelId}:${targetRef}`;
}

/** In-memory widget mapping adapter for local development and tests. */
export class MemoryCanvasWidgetMappingRepository implements CanvasWidgetMappingRepository {
  async getMapping(storeHash: string, channelId: number, targetRef: string): Promise<CanvasWidgetMappingRecord | null> {
    return memoryMappings.get(mappingKey(storeHash, channelId, targetRef)) ?? null;
  }

  async saveMapping(input: SaveCanvasWidgetMappingInput): Promise<CanvasWidgetMappingRecord> {
    memoryMappings.set(mappingKey(input.storeHash, input.channelId, input.targetRef), input);
    return input;
  }
}

/** Prisma-backed widget mapping adapter for deployed Canvas V2 instances. */
export class PrismaCanvasWidgetMappingRepository implements CanvasWidgetMappingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getMapping(storeHash: string, channelId: number, targetRef: string): Promise<CanvasWidgetMappingRecord | null> {
    const mapping = await this.prisma.canvasWidgetMapping.findUnique({
      where: {
        storeHash_channelId_targetRef: { channelId, storeHash, targetRef },
      },
    });
    if (!mapping) return null;

    return {
      channelId: mapping.channelId,
      configurationUuid: mapping.configurationUuid,
      placementUuid: mapping.placementUuid,
      storeHash: mapping.storeHash,
      targetRef: mapping.targetRef,
      templateUuid: mapping.templateUuid,
    };
  }

  async saveMapping(input: SaveCanvasWidgetMappingInput): Promise<CanvasWidgetMappingRecord> {
    await this.prisma.store.upsert({
      create: { storeHash: input.storeHash },
      update: {},
      where: { storeHash: input.storeHash },
    });
    const mapping = await this.prisma.canvasWidgetMapping.upsert({
      create: {
        channelId: input.channelId,
        configurationUuid: input.configurationUuid,
        placementUuid: input.placementUuid,
        storeHash: input.storeHash,
        targetRef: input.targetRef,
        templateUuid: input.templateUuid,
      },
      update: {
        configurationUuid: input.configurationUuid,
        placementUuid: input.placementUuid,
        templateUuid: input.templateUuid,
      },
      where: {
        storeHash_channelId_targetRef: {
          channelId: input.channelId,
          storeHash: input.storeHash,
          targetRef: input.targetRef,
        },
      },
    });

    return {
      channelId: mapping.channelId,
      configurationUuid: mapping.configurationUuid,
      placementUuid: mapping.placementUuid,
      storeHash: mapping.storeHash,
      targetRef: mapping.targetRef,
      templateUuid: mapping.templateUuid,
    };
  }
}

/** Returns the active widget mapping repository for the current runtime. */
export function getCanvasWidgetMappingRepository(): CanvasWidgetMappingRepository {
  const prisma = getOptionalPrismaClient();
  if (prisma) {
    prismaRepository ??= new PrismaCanvasWidgetMappingRepository(prisma);
    return prismaRepository;
  }

  memoryRepository ??= new MemoryCanvasWidgetMappingRepository();
  return memoryRepository;
}
