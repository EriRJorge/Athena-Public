import { describe, expect, it } from "vitest";
import { MemoryStore } from "../src/adapters/memory-store";
import { SNMMemoryStore } from "../src/adapters/snm-memory";
import { AthenaCore } from "../src/core/athena-core";

function separation(left: { x: number; y: number }, right: { x: number; y: number }): number {
  return Math.hypot(right.x - left.x, right.y - left.y);
}

describe("SNM associative memory adapter", () => {
  it("keeps the standard in-memory store as AthenaCore's default", () => {
    const core = new AthenaCore();
    expect(core.memoryStore).toBeInstanceOf(MemoryStore);
    expect(core.processIntent("local demo intent", "session-default").adapter).toBe("STANDARD");
  });

  it("creates bounded four-state concept nodes and surfaces memory hits through AthenaCore", () => {
    const memory = new SNMMemoryStore();
    const firstId = memory.remember("calendar planning", "session-alpha");
    const secondId = memory.remember("focus block", "session-alpha");
    expect(firstId).not.toBe(secondId);
    expect(memory.getNodeCount()).toBe(2);
    expect(memory.getNodes().every((node) =>
      node.position.x >= -100 && node.position.x <= 100 &&
      node.position.y >= -100 && node.position.y <= 100 &&
      node.mass >= 1 && node.activation >= 0 && node.activation <= 1 &&
      node.connections instanceof Map,
    )).toBe(true);

    const core = new AthenaCore(memory);
    const trace = core.processIntent("calendar planning", "session-alpha");
    expect(trace.adapter).toBe("SNM");
    expect(trace.hits.length).toBeGreaterThan(0);
    expect(trace.hits[0]?.concepts).toContain("calendar planning");
    expect(memory.recall("calendar planning", "other-session")).toEqual([]);
  });

  it("pulls co-activated concepts closer in their shared session", () => {
    const memory = new SNMMemoryStore({
      attractionStrength: 0.8,
      connectionRadius: 200,
      mergeThreshold: 0.01,
    });
    memory.remember("concept-amber", "session-beta");
    memory.remember("concept-cobalt", "session-beta");
    const [initialLeft, initialRight] = memory.getNodes();
    if (!initialLeft || !initialRight) throw new Error("Expected two test nodes.");
    const initialDistance = separation(initialLeft.position, initialRight.position);

    memory.coactivate(["concept-amber", "concept-cobalt"], "session-beta");
    const [movedLeft, movedRight] = memory.getNodes();
    if (!movedLeft || !movedRight) throw new Error("Expected two nodes after a non-merge coactivation.");
    expect(separation(movedLeft.position, movedRight.position)).toBeLessThan(initialDistance);
    expect(movedLeft.connections.get(movedRight.id)).toBeGreaterThan(0);
  });

  it("coalesces close nodes into a macro-node with combined concepts and mass", () => {
    const memory = new SNMMemoryStore({
      attractionStrength: 0.8,
      connectionRadius: 200,
      mergeThreshold: 0.75,
    });
    memory.remember("concept-silver", "session-gamma");
    memory.remember("concept-indigo", "session-gamma");
    for (let tick = 0; tick < 80; tick += 1) {
      memory.coactivate(["concept-silver", "concept-indigo"], "session-gamma");
    }

    expect(memory.getNodeCount()).toBe(1);
    expect(memory.mergesExecuted).toBe(1);
    const macroNode = memory.getNodes()[0];
    expect(macroNode?.mass).toBe(2);
    expect([...macroNode?.concepts ?? []]).toEqual(expect.arrayContaining(["concept-silver", "concept-indigo"]));
    expect(memory.recall("concept-silver", "session-gamma")[0]?.mass).toBe(2);
  });

  it("keeps overlapping concept labels spatially isolated between sessions", () => {
    const memory = new SNMMemoryStore({
      attractionStrength: 0.8,
      connectionRadius: 200,
      mergeThreshold: 2,
    });
    for (let tick = 0; tick < 80; tick += 1) {
      memory.coactivate(["shared concept", "private alpha"], "session-private");
      memory.coactivate(["shared concept", "public beta"], "session-public");
    }

    const publicHits = memory.recall("shared concept", "session-public");
    expect(publicHits.length).toBeGreaterThan(0);
    expect(publicHits.flatMap((hit) => hit.concepts)).toContain("public beta");
    expect(publicHits.flatMap((hit) => hit.concepts)).not.toContain("private alpha");
  });
});
