import type { IMemoryStore, MemoryHit } from "./interfaces";

export interface MNMPosition {
  x: number;
  y: number;
}

export interface MNMNode {
  id: string;
  concepts: Set<string>;
  position: MNMPosition;
  connections: Map<string, number>;
  mass: number;
  activation: number;
  sessions: Set<string>;
}

export interface MNMMemoryOptions {
  attractionStrength?: number;
  repulsionStrength?: number;
  connectionRadius?: number;
  mergeThreshold?: number;
  distanceDecay?: number;
  pruningRate?: number;
  maxNodes?: number;
}

const defaults: Required<MNMMemoryOptions> = {
  attractionStrength: 0.28,
  repulsionStrength: 0.012,
  connectionRadius: 36,
  mergeThreshold: 0.85,
  distanceDecay: 0.018,
  pruningRate: 0.002,
  maxNodes: 512,
};

function normalizeConcept(value: string): string {
  const normalized = value.trim().toLocaleLowerCase("en-US");
  if (!normalized || normalized.length > 160 || /[\u0000-\u001f\u007f]/u.test(normalized)) {
    throw new TypeError("Concept must contain 1-160 printable characters.");
  }
  return normalized;
}

function tokens(value: string): Set<string> {
  return new Set(value.split(/[^\p{L}\p{N}]+/u).filter((term) => term.length > 2));
}

function lexicalSimilarity(query: string, concepts: Iterable<string>): number {
  const queryTerms = tokens(query);
  if (queryTerms.size === 0) return 0;
  let best = 0;
  for (const concept of concepts) {
    const conceptTerms = tokens(concept);
    let shared = 0;
    for (const term of queryTerms) if (conceptTerms.has(term)) shared += 1;
    const score = shared / (queryTerms.size + conceptTerms.size - shared || 1);
    best = Math.max(best, score);
  }
  return best;
}

function distance(left: MNMPosition, right: MNMPosition): number {
  return Math.hypot(right.x - left.x, right.y - left.y);
}

function sessionConceptKey(sessionId: string, concept: string): string {
  return `${sessionId}\u0000${concept}`;
}

function initialPosition(seed: string): MNMPosition {
  let hash = 2166136261;
  for (const character of seed) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  const unsigned = hash >>> 0;
  const angle = (unsigned % 3600) / 3600 * Math.PI * 2;
  const radius = 25 + ((unsigned >>> 12) % 700) / 10;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

export class MNMMemoryStore implements IMemoryStore {
  public readonly name = "MNM";
  private readonly nodes = new Map<string, MNMNode>();
  private readonly conceptIndex = new Map<string, string>();
  private readonly options: Required<MNMMemoryOptions>;
  private nextId = 1;
  public mergesExecuted = 0;

  constructor(options: MNMMemoryOptions = {}) {
    this.options = { ...defaults, ...options };
  }

  getNodeCount(): number {
    return this.nodes.size;
  }

  getNodes(): MNMNode[] {
    return [...this.nodes.values()];
  }

  remember(rawConcept: string, sessionId: string): string {
    if (!sessionId.trim()) throw new TypeError("sessionId must not be empty.");
    return this.ensureNode(normalizeConcept(rawConcept), sessionId);
  }

  coactivate(rawConcepts: readonly string[], sessionId: string): void {
    if (!sessionId.trim()) throw new TypeError("sessionId must not be empty.");
    const concepts = [...new Set(rawConcepts.slice(0, 32).map(normalizeConcept))];
    const activeNodes = new Set<string>();
    for (const concept of concepts) {
      const id = this.remember(concept, sessionId);
      activeNodes.add(id);
    }
    for (const node of this.nodes.values()) node.activation *= 0.72;
    for (const id of activeNodes) {
      const node = this.nodes.get(id);
      if (node) {
        node.activation = 1;
        node.sessions.add(sessionId);
      }
    }
    this.tick(activeNodes);
  }

  recall(query: string, sessionId: string, limit = 5): MemoryHit[] {
    const normalized = normalizeConcept(query);
    const safeLimit = Math.min(20, Math.max(0, Math.floor(limit)));
    const queryNodeId = this.conceptIndex.get(sessionConceptKey(sessionId, normalized));
    const queryNode = queryNodeId ? this.nodes.get(queryNodeId) : undefined;
    return [...this.nodes.values()]
      .filter((node) => node.sessions.has(sessionId))
      .map((node) => {
        const spatialDistance = queryNode ? distance(queryNode.position, node.position) : Number.POSITIVE_INFINITY;
        const lexicalScore = lexicalSimilarity(normalized, node.concepts);
        const spatialScore = Number.isFinite(spatialDistance) ? 1 / (1 + spatialDistance / 50) : 0;
        const score = Math.max(lexicalScore, spatialScore * 0.65);
        return {
          id: node.id,
          concepts: [...node.concepts].sort(),
          mass: node.mass,
          similarity: Number(score.toFixed(4)),
          distance: Number.isFinite(spatialDistance) ? Number(spatialDistance.toFixed(4)) : 0,
        };
      })
      .filter((hit) => hit.similarity > 0)
      .sort((left, right) => right.similarity - left.similarity || right.mass - left.mass || left.id.localeCompare(right.id))
      .slice(0, safeLimit);
  }

  private ensureNode(concept: string, sessionId: string): string {
    const indexKey = sessionConceptKey(sessionId, concept);
    const existingId = this.conceptIndex.get(indexKey);
    const existing = existingId ? this.nodes.get(existingId) : undefined;
    if (existing) {
      return existing.id;
    }
    if (this.nodes.size >= this.options.maxNodes) {
      throw new Error("MNM node capacity reached; evict or reset the session before adding concepts.");
    }
    const id = `mnm-${String(this.nextId++).padStart(5, "0")}`;
    const node: MNMNode = {
      id,
      concepts: new Set([concept]),
      position: initialPosition(concept),
      connections: new Map(),
      mass: 1,
      activation: 0,
      sessions: new Set([sessionId]),
    };
    this.nodes.set(id, node);
    this.conceptIndex.set(indexKey, id);
    return id;
  }

  private tick(activeNodes: ReadonlySet<string>): void {
    const nodes = [...this.nodes.values()];
    const forces = new Map(nodes.map((node) => [node.id, { x: 0, y: 0 }]));
    const signals = new Map(nodes.map((node) => [node.id, 0]));
    for (const source of nodes) {
      for (const [targetId, weight] of source.connections) {
        const target = this.nodes.get(targetId);
        if (!target) continue;
        const signal = source.activation * weight * Math.exp(-this.options.distanceDecay * distance(source.position, target.position));
        signals.set(target.id, (signals.get(target.id) ?? 0) + signal);
      }
    }
    for (let leftIndex = 0; leftIndex < nodes.length; leftIndex += 1) {
      const left = nodes[leftIndex];
      if (!left) continue;
      for (let rightIndex = leftIndex + 1; rightIndex < nodes.length; rightIndex += 1) {
        const right = nodes[rightIndex];
        if (!right) continue;
        if (![...left.sessions].some((session) => right.sessions.has(session))) continue;
        const dx = right.position.x - left.position.x;
        const dy = right.position.y - left.position.y;
        const range = Math.hypot(dx, dy);
        if (range === 0) continue;
        const bothActive = activeNodes.has(left.id) && activeNodes.has(right.id);
        const connected = left.connections.get(right.id);
        const edgeWeight = connected ?? 0.2;
        const attractive = bothActive && edgeWeight >= 0;
        const repulsive = !bothActive || edgeWeight < 0;
        let strength = 0;
        if (attractive) strength = this.options.attractionStrength * Math.max(0.1, edgeWeight);
        else if (repulsive && range < this.options.connectionRadius * 1.5) {
          strength = -this.options.repulsionStrength / Math.max(1, range);
        }
        if (strength === 0) continue;
        const force = forces.get(left.id);
        const otherForce = forces.get(right.id);
        if (!force || !otherForce) continue;
        const forceDistance = Math.min(range, 12);
        force.x += dx / range * strength * forceDistance;
        force.y += dy / range * strength * forceDistance;
        otherForce.x -= dx / range * strength * forceDistance;
        otherForce.y -= dy / range * strength * forceDistance;
        if (bothActive && range <= this.options.connectionRadius && connected === undefined) {
          left.connections.set(right.id, 0.22);
          right.connections.set(left.id, 0.22);
        }
      }
    }
    for (const node of nodes) {
      const force = forces.get(node.id);
      if (!force) continue;
      node.position.x += force.x / node.mass;
      node.position.y += force.y / node.mass;
      if (!activeNodes.has(node.id)) {
        node.activation = Math.max(0, Math.min(1, node.activation * 0.72 + (signals.get(node.id) ?? 0) * 0.12));
      }
    }
    this.decayEdges();
    this.mergeCloseNodes();
  }

  private decayEdges(): void {
    const visited = new Set<string>();
    for (const node of this.nodes.values()) {
      for (const [otherId, weight] of node.connections) {
        const key = [node.id, otherId].sort().join("|");
        if (visited.has(key)) continue;
        visited.add(key);
        const other = this.nodes.get(otherId);
        if (!other) {
          node.connections.delete(otherId);
          continue;
        }
        const edgeDistance = distance(node.position, other.position);
        const rate = this.options.pruningRate * (1 + this.options.distanceDecay * edgeDistance);
        const decayed = weight * (1 - rate);
        if (Math.abs(decayed) < 0.035) {
          node.connections.delete(otherId);
          other.connections.delete(node.id);
        } else {
          node.connections.set(otherId, decayed);
          other.connections.set(node.id, decayed);
        }
      }
    }
  }

  private mergeCloseNodes(): void {
    let didMerge = true;
    while (didMerge) {
      didMerge = false;
      const nodes = [...this.nodes.values()];
      outer: for (let leftIndex = 0; leftIndex < nodes.length; leftIndex += 1) {
        const left = nodes[leftIndex];
        if (!left) continue;
        for (let rightIndex = leftIndex + 1; rightIndex < nodes.length; rightIndex += 1) {
          const right = nodes[rightIndex];
          if (!right || ![...left.sessions].some((session) => right.sessions.has(session)) ||
            distance(left.position, right.position) >= this.options.mergeThreshold) continue;
          this.merge(left, right);
          this.mergesExecuted += 1;
          didMerge = true;
          break outer;
        }
      }
    }
  }

  private merge(left: MNMNode, right: MNMNode): void {
    const totalMass = left.mass + right.mass;
    left.position = {
      x: (left.position.x * left.mass + right.position.x * right.mass) / totalMass,
      y: (left.position.y * left.mass + right.position.y * right.mass) / totalMass,
    };
    left.mass = totalMass;
    left.activation = Math.max(left.activation, right.activation);
    for (const concept of right.concepts) {
      left.concepts.add(concept);
      for (const session of right.sessions) this.conceptIndex.set(sessionConceptKey(session, concept), left.id);
    }
    for (const session of right.sessions) left.sessions.add(session);
    for (const [neighborId, weight] of right.connections) {
      if (neighborId === left.id) continue;
      const neighbor = this.nodes.get(neighborId);
      if (!neighbor) continue;
      const oldWeight = left.connections.get(neighborId) ?? 0;
      const combined = Math.max(oldWeight, weight);
      left.connections.set(neighborId, combined);
      neighbor.connections.delete(right.id);
      neighbor.connections.set(left.id, combined);
    }
    left.connections.delete(right.id);
    this.nodes.delete(right.id);
  }
}
