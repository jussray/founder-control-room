import { parseObservationInstant } from "./digestWindow.js";

export interface ExistingEvidence {
  classification: string;
  confidence: number;
  source: string;
  lastSeenAt: string;
}

export interface IncomingEvidence {
  classification: string;
  confidence: number;
  observedAt: string;
}

export type EvidenceRefresh = "skip" | "touch" | "replace";

function rank(classification: string): number {
  switch (classification) {
    case "confirmed": return 3;
    case "probable": return 2;
    case "possible": return 1;
    default: return 0;
  }
}

function validConfidence(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

/** Preserve founder decisions, evidence quality and monotonic observation time. */
export function planEvidenceRefresh(existing: ExistingEvidence, incoming: IncomingEvidence): EvidenceRefresh {
  const previousRank = rank(existing.classification);
  const incomingRank = rank(incoming.classification);
  let previousTime: bigint;
  let nextTime: bigint;
  try {
    previousTime = parseObservationInstant(existing.lastSeenAt);
    nextTime = parseObservationInstant(incoming.observedAt);
  } catch {
    return "skip";
  }
  if (!previousRank || !incomingRank || !validConfidence(existing.confidence) ||
      !validConfidence(incoming.confidence) || nextTime <= previousTime ||
      !["github_mcp", "github_rest", "exa_mcp", "manual"].includes(existing.source)) return "skip";
  if (existing.source === "manual") return "touch";
  return incomingRank > previousRank ||
    (incomingRank === previousRank && incoming.confidence > existing.confidence)
    ? "replace" : "touch";
}
