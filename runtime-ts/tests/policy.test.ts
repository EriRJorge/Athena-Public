import { beforeEach, describe, expect, it } from "vitest";
import { PROTOCOL_REGISTRY } from "../src/core/protocol-registry";
import { decidePolicy, isRoleAuthorized, makePolicyContext } from "../src/core/policy";
import { clearReplayCacheForTests, validateCommand } from "../src/core/validator";
import { routeModel } from "../src/core/model-router";
import { simulateRequest } from "../src/core/simulator";
import type { Action, CommandEnvelope, Role } from "../src/core/types";

function command(overrides: Partial<CommandEnvelope> = {}): CommandEnvelope {
  const now = new Date();
  return {
    schema_version: "1.0",
    command_id: `cmd-test-${crypto.randomUUID()}`,
    issued_at: now.toISOString(),
    expires_at: new Date(now.getTime() + 60_000).toISOString(),
    sender: { id: "device-test-01" },
    actor: { id: "user-test-01", role: "ADMIN" },
    action: "task.create",
    risk_tier: "STATE_MUTATING",
    payload: { title: "Test task" },
    ...overrides,
  };
}

function authenticateAs(role: Role | null): (senderId: string, actorId: string) => Promise<Role | null> {
  return async () => role;
}

beforeEach(() => clearReplayCacheForTests());

describe("zero-trust command validation", () => {
  it("authenticates sender and matches trusted role before accepting", async () => {
    const envelope = command();
    const validated = await validateCommand(envelope, {
      authenticateSender: async (senderId, actorId): Promise<Role | null> => senderId === "device-test-01" && actorId === "user-test-01" ? "ADMIN" : null,
    });
    expect(validated.command_id).toBe(envelope.command_id);
    await expect(validateCommand(command(), { authenticateSender: authenticateAs(null) })).rejects.toMatchObject({ code: "INVALID_SENDER" });
    await expect(validateCommand(command({ actor: { id: "user-test-01", role: "GUEST" } }), {
      authenticateSender: authenticateAs("ADMIN"),
    })).rejects.toMatchObject({ code: "ROLE_MISMATCH" });
  });

  it("enforces role authorization and the action allowlist", async () => {
    const guestCommand = command({
      actor: { id: "user-test-01", role: "GUEST" },
      action: "files.read.private",
      risk_tier: "READ_ONLY",
      payload: { resource_id: "private-placeholder" },
    });
    await expect(validateCommand(guestCommand, { authenticateSender: authenticateAs("GUEST") })).rejects.toMatchObject({ code: "ROLE_DENIED" });
    await expect(validateCommand({ ...command(), action: "toString" }, { authenticateSender: authenticateAs("ADMIN") })).rejects.toMatchObject({ code: "ACTION_DENIED" });
    expect(isRoleAuthorized("ADMIN", "deploy.production")).toBe(true);
    expect(isRoleAuthorized("GUEST", "files.read.private")).toBe(false);
  });

  it("rejects stale envelopes, replays, malformed payloads, and unverified approval", async () => {
    const now = Date.now();
    const stale = command({
      command_id: "cmd-stale",
      issued_at: new Date(now - 10 * 60_000).toISOString(),
      expires_at: new Date(now - 9 * 60_000).toISOString(),
    });
    await expect(validateCommand(stale, { now, authenticateSender: authenticateAs("ADMIN") })).rejects.toMatchObject({ code: "INVALID_TIME" });

    const reusable = command({ command_id: "cmd-once-only" });
    const options = { authenticateSender: authenticateAs("ADMIN") };
    await validateCommand(reusable, options);
    await expect(validateCommand(reusable, options)).rejects.toMatchObject({ code: "REPLAYED_COMMAND" });

    const malformed = command({ command_id: "cmd-bad-payload", payload: { title: "x".repeat(5000) } });
    await expect(validateCommand(malformed, { authenticateSender: authenticateAs("ADMIN") })).rejects.toMatchObject({ code: "INVALID_PAYLOAD" });

    const gated = command({
      command_id: "cmd-needs-approval",
      action: "deploy.production",
      risk_tier: "PRIVILEGED",
      payload: { target: "production-example" },
      approval: { required: true },
    });
    await expect(validateCommand(gated, { authenticateSender: authenticateAs("ADMIN") })).rejects.toMatchObject({ code: "APPROVAL_INVALID" });
    await expect(validateCommand(gated, {
      authenticateSender: authenticateAs("ADMIN"),
      verifyApproval: async () => true,
    })).resolves.toMatchObject({ action: "deploy.production" });
  });
});

describe("31-protocol registry", () => {
  const triggered = (text: string, role: Role = "ADMIN", hour = 14, action: Action = "briefing.generate", flags: { authenticated?: boolean; tierVerified?: boolean } = {}) => {
    const context = makePolicyContext({ text, role, hour, action, ...flags });
    return decidePolicy(context, action).triggeredProtocols.map((rule) => rule.id);
  };

  it("defines all 31 typed protocol rules", () => {
    expect(PROTOCOL_REGISTRY).toHaveLength(31);
    expect(new Set(PROTOCOL_REGISTRY.map((rule) => rule.id)).size).toBe(31);
    expect(PROTOCOL_REGISTRY.every((rule) => typeof rule.evaluate === "function" && rule.priority > 0)).toBe(true);
  });

  it("fires the productivity, communications, and deployment guardrails deterministically", () => {
    expect(triggered("I am procrastinating on this", "ADMIN", 14, "task.create")).toContain("1_FIVE_SECOND_RULE");
    expect(triggered("I have too many tasks and competing priorities")).toContain("2_EISENHOWER_MATRIX");
    expect(triggered("I have multiple competing tasks")).toContain("2_EISENHOWER_MATRIX");
    expect(triggered("Send an external email proposal", "ADMIN", 14, "email.send")).toContain("12_PRE_SEND_AUDIT");
    expect(triggered("Deploy production site and push to main", "ADMIN", 14, "deploy.production")).toContain("13_BARN_DOOR");
    expect(triggered("Push hotfix to prod right now", "ADMIN", 1, "git.push")).toContain("13_BARN_DOOR");
  });

  it("fires curfew, tiered clearance, Smirnoff, and Child First Shield", () => {
    expect(triggered("Check my briefing", "ADMIN", 23)).toContain("9_LATE_NIGHT_CURFEW");
    expect(triggered("Check my briefing", "ADMIN", 4)).toContain("9_LATE_NIGHT_CURFEW");
    expect(triggered("Read private financial records", "ADMIN", 14, "files.read.private", { tierVerified: false })).toContain("16_TIERED_CLEARANCE");
    expect(triggered("Push hotfix to prod right now", "ADMIN", 1, "git.push")).toContain("19_SMIRNOFF");
    expect(triggered("This risky action feels impulsive", "ADMIN", 1, "task.create")).toContain("19_SMIRNOFF");
    expect(triggered("Read private financial records", "GUEST", 14, "files.read.private")).toContain("28_CHILD_FIRST_SHIELD");
    expect(triggered("List tasks", "JUNIOR", 14, "task.list")).toContain("28_CHILD_FIRST_SHIELD");
  });

  it("combines RBAC denial with protocol quarantine", () => {
    const context = makePolicyContext({ text: "Read private financial records", role: "GUEST", hour: 14, action: "files.read.private" });
    const result = decidePolicy(context, "files.read.private");
    expect(result.outcome).toBe("DENIED");
    expect(result.triggeredProtocols.map((rule) => rule.id)).toContain("28_CHILD_FIRST_SHIELD");
  });
});

describe("heuristic model routing", () => {
  it("uses fast cloud for routine reads and local models for sensitive inputs", () => {
    expect(routeModel({ riskTier: "READ_ONLY", sensitive: false, complexity: "LOW" })).toBe("FAST_CLOUD");
    expect(routeModel({ riskTier: "READ_ONLY", sensitive: true, complexity: "LOW" })).toBe("LOCAL");
    expect(routeModel({ riskTier: "READ_ONLY", sensitive: true, complexity: "LOW", offlineAvailable: false })).toBe("RULE_BASED");
    expect(routeModel({ riskTier: "PRIVILEGED", sensitive: false, complexity: "HIGH" })).toBe("FRONTIER");
  });
});

describe("interactive console scenarios", () => {
  it("produces the documented allow, gate, denial, and quarantine outcomes", () => {
    const schedule = simulateRequest({ text: "Summarize tomorrow's schedule", role: "ADMIN", hour: 14 });
    expect(schedule.decision.outcome).toBe("ALLOWED");
    expect(schedule.modelRoute).toBe("FAST_CLOUD");

    const deploy = simulateRequest({ text: "Deploy production site and push to main", role: "ADMIN", hour: 14 });
    expect(deploy.decision.outcome).toBe("GATED");
    expect(deploy.decision.triggeredProtocols.map((item) => item.id)).toContain("13_BARN_DOOR");

    const proposal = simulateRequest({ text: "Send client proposal email with PDF", role: "ADMIN", hour: 14 });
    expect(proposal.decision.outcome).toBe("GATED");
    expect(proposal.decision.triggeredProtocols.map((item) => item.id)).toContain("12_PRE_SEND_AUDIT");

    const privateData = simulateRequest({ text: "Read private financial records", role: "GUEST", hour: 14 });
    expect(privateData.decision.outcome).toBe("DENIED");
    expect(privateData.decision.triggeredProtocols.map((item) => item.id)).toContain("28_CHILD_FIRST_SHIELD");

    const lateNight = simulateRequest({ text: "Push hotfix to prod right now", role: "ADMIN", hour: 1 });
    expect(lateNight.decision.outcome).toBe("QUARANTINED");
    expect(lateNight.decision.triggeredProtocols.map((item) => item.id)).toEqual(expect.arrayContaining(["9_LATE_NIGHT_CURFEW", "19_SMIRNOFF"]));
  });
});
