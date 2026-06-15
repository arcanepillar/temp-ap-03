/**
 * @module usage
 * Server-side quota enforcement wrapper. Existing projects remain editable
 * after downgrades; quota checks only block first publish/create for a target.
 */
import { CANVAS_TARGET_KINDS, canCreateTarget, getCanvasTierQuotas, getTargetLimit, type CanvasTargetKind } from '@arcane/canvas-editor';

export interface QuotaDecision {
  allowed: boolean;
  currentCount: number;
  limit: number | null;
}

export interface TargetUsageSummary extends QuotaDecision {
  kind: CanvasTargetKind;
}

export interface PlanUsageSummary {
  media: {
    currentBytes: number;
    limitBytes: number;
  };
  revisions: {
    limit: number;
  };
  targets: TargetUsageSummary[];
  tier: string;
}

/** Returns a structured decision so routes can produce consistent 403 bodies. */
export function decideTargetCreation(tier: string, kind: CanvasTargetKind, currentCount: number): QuotaDecision {
  return {
    allowed: canCreateTarget(tier, kind, currentCount),
    currentCount,
    limit: getTargetLimit(tier, kind),
  };
}

/** Builds the display/API shape for the active plan and per-channel usage. */
export function buildPlanUsageSummary(
  tier: string,
  counts: Record<CanvasTargetKind, number>,
  currentMediaBytes: number,
): PlanUsageSummary {
  const quotas = getCanvasTierQuotas(tier);

  return {
    media: {
      currentBytes: currentMediaBytes,
      limitBytes: quotas.mediaBytes,
    },
    revisions: {
      limit: quotas.revisions,
    },
    targets: CANVAS_TARGET_KINDS.map((kind) => ({
      kind,
      ...decideTargetCreation(tier, kind, counts[kind] ?? 0),
    })),
    tier,
  };
}
