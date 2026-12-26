import { decidePolicy, inferAction, makePolicyContext, riskForAction } from "./policy";
import { routeModel } from "./model-router";
import { AthenaCore } from "./athena-core";
import { SNMMemoryStore } from "../adapters/snm-memory";
import type { MemoryHit } from "../adapters/interfaces";
import type { Action, CommandEnvelope, ModelRoute, PolicyDecision, Role } from "./types";

export type MemoryAdapterMode = "STANDARD" | "SNM";

export interface SimulationInput {
  text: string;
  role: Role;
  hour: number;
  memoryAdapter?: MemoryAdapterMode;
}

export interface SimulationResult {
  envelope: CommandEnvelope;
  decision: PolicyDecision;
  modelRoute: ModelRoute;
  memoryAdapter: string;
  memoryHits: MemoryHit[];
  auditLog: Array<{ at: string; event: string; detail: string }>;
}

const memoryCores: Record<MemoryAdapterMode, AthenaCore> = {
  STANDARD: new AthenaCore(),
  SNM: new AthenaCore(new SNMMemoryStore()),
};

function payloadFor(action: Action, text: string): Record<string, unknown> {
  switch (action) {
    case "calendar.read":
    case "briefing.generate":
      return { query: text };
    case "task.create":
      return { title: text };
    case "task.list":
      return { filter: text };
    case "deploy.production":
      return { target: "production-example", branch: "main" };
    case "email.send":
      return { to: "recipient-example", subject: "Proposal draft", body: text, attachment: "proposal-example.pdf" };
    case "files.read.private":
      return { resource_id: "private-resource-placeholder", query: text };
    case "dns.change":
      return { record: "record-example", value: "value-placeholder" };
    case "git.push":
      return { repository: "repository-example", branch: "main" };
    case "db.migrate":
      return { migration_id: "migration-example", environment: "production" };
  }
}

export function simulateRequest(input: SimulationInput): SimulationResult {
  const text = input.text.trim();
  const action = inferAction(text);
  const riskTier = riskForAction(action);
  const now = new Date();
  const issuedAt = now.toISOString();
  const envelope: CommandEnvelope = {
    schema_version: "1.0",
    command_id: `cmd-${crypto.randomUUID()}`,
    issued_at: issuedAt,
    expires_at: new Date(now.getTime() + 5 * 60_000).toISOString(),
    sender: { id: "device-example-local" },
    actor: { id: "user-example-local", role: input.role },
    action,
    risk_tier: riskTier,
    payload: payloadFor(action, text),
    ...(riskTier === "PRIVILEGED" || riskTier === "EXTERNAL_COMMS" ? { approval: { required: true } } : {}),
  };
  const context = makePolicyContext({ text, role: input.role, hour: input.hour, action });
  const decision = decidePolicy(context, action);
  const memoryTrace = memoryCores[input.memoryAdapter ?? "STANDARD"].processIntent(text, "demo-session-local");
  const sensitive = action === "files.read.private" || action === "email.send";
  const modelRoute = routeModel({
    riskTier,
    sensitive,
    complexity: /and|analyze|research|compare|synthesize/i.test(text) ? "HIGH" : "LOW",
  });
  const at = now.toISOString();
  const auditLog = [
    { at, event: "COMMAND_RECEIVED", detail: `Local demo envelope ${envelope.command_id} created.` },
    { at, event: "POLICY_DECISION", detail: `${decision.outcome}: ${decision.reason}` },
    { at, event: "MEMORY_ADAPTER", detail: `${memoryTrace.adapter} associative memory; process-local only.` },
    { at, event: "MODEL_ROUTE_SELECTED", detail: `${modelRoute}; no model request is sent by this demo.` },
  ];
  return { envelope, decision, modelRoute, memoryAdapter: memoryTrace.adapter, memoryHits: memoryTrace.hits, auditLog };
}
