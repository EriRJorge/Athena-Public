export interface MemoryHit {
  id: string;
  concepts: string[];
  mass: number;
  similarity: number;
  distance: number;
}

export interface IMemoryStore {
  readonly name: string;
  remember(concept: string, sessionId: string): string;
  coactivate(concepts: readonly string[], sessionId: string): void;
  recall(query: string, sessionId: string, limit?: number): MemoryHit[];
}
