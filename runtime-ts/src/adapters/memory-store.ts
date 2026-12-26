import type { IMemoryStore, MemoryHit } from "./interfaces";

interface StoredConcept {
  id: string;
  value: string;
  sessionId: string;
  activations: number;
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase("en-US").slice(0, 160);
}

function terms(value: string): Set<string> {
  return new Set(normalize(value).split(/[^\p{L}\p{N}]+/u).filter((term) => term.length > 2));
}

function similarity(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0;
  let intersection = 0;
  for (const term of left) if (right.has(term)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

export class MemoryStore implements IMemoryStore {
  public readonly name = "STANDARD";
  private readonly records = new Map<string, StoredConcept>();
  private readonly maxRecords: number;

  constructor(maxRecords = 512) {
    this.maxRecords = Math.max(1, Math.floor(maxRecords));
  }

  remember(rawConcept: string, sessionId: string): string {
    this.coactivate([rawConcept], sessionId);
    return `${sessionId}:${normalize(rawConcept)}`;
  }

  coactivate(concepts: readonly string[], sessionId: string): void {
    if (!sessionId.trim()) throw new TypeError("sessionId must not be empty.");
    for (const rawConcept of concepts) {
      const concept = normalize(rawConcept);
      if (!concept) continue;
      const id = `${sessionId}:${concept}`;
      const existing = this.records.get(id);
      if (existing) {
        existing.activations += 1;
      } else {
        this.records.set(id, { id, value: concept, sessionId, activations: 1 });
      }
    }
    while (this.records.size > this.maxRecords) {
      const oldest = this.records.keys().next().value;
      if (oldest === undefined) break;
      this.records.delete(oldest);
    }
  }

  recall(query: string, sessionId: string, limit = 5): MemoryHit[] {
    const queryTerms = terms(query);
    const safeLimit = Math.min(20, Math.max(0, Math.floor(limit)));
    return [...this.records.values()]
      .filter((record) => record.sessionId === sessionId)
      .map((record) => {
        const score = similarity(queryTerms, terms(record.value));
        return {
          id: record.id,
          concepts: [record.value],
          mass: 1,
          similarity: score,
          distance: 1 - score,
          activations: record.activations,
        };
      })
      .filter((hit) => hit.similarity > 0)
      .sort((left, right) => right.similarity - left.similarity || right.activations - left.activations || left.id.localeCompare(right.id))
      .slice(0, safeLimit)
      .map(({ activations: _activations, ...hit }) => hit);
  }
}
