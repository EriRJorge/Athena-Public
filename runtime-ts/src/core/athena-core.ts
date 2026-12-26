import { MemoryStore } from "../adapters/memory-store";
import type { IMemoryStore, MemoryHit } from "../adapters/interfaces";

export interface MemoryTrace {
  adapter: string;
  hits: MemoryHit[];
}

function conceptsFromIntent(intent: string): string[] {
  const normalized = intent.trim().slice(0, 160);
  const tokens = normalized.split(/[^\p{L}\p{N}]+/u).filter((token) => token.length > 3).map((token) => token.slice(0, 160));
  return [...new Set([normalized, ...tokens])].slice(0, 24);
}

export class AthenaCore {
  public readonly memoryStore: IMemoryStore;

  constructor(memoryStore: IMemoryStore = new MemoryStore()) {
    this.memoryStore = memoryStore;
  }

  processIntent(intent: string, sessionId: string, limit = 5): MemoryTrace {
    if (!intent.trim()) throw new TypeError("Intent must not be empty.");
    if (!sessionId.trim()) throw new TypeError("Session identifier must not be empty.");
    const boundedIntent = intent.trim().slice(0, 160);
    this.memoryStore.coactivate(conceptsFromIntent(boundedIntent), sessionId);
    return {
      adapter: this.memoryStore.name,
      hits: this.memoryStore.recall(boundedIntent, sessionId, limit),
    };
  }
}
