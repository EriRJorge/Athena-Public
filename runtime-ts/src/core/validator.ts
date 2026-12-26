import { ACTIONS, ROLE_TIERS } from "./types";
import type { Action, CommandEnvelope, Role } from "./types";
import { isRoleAuthorized, riskForAction } from "./policy";

const MAX_PAYLOAD_BYTES = 16 * 1024;
const MAX_DEPTH = 8;
const MAX_TTL_MS = 5 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 30 * 1000;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const seenCommandIds = new Set<string>();
const inFlightCommandIds = new Set<string>();

const APPROVAL_ACTIONS = new Set<Action>(["email.send", "deploy.production", "dns.change", "git.push", "db.migrate"]);
const ENVELOPE_KEYS = new Set(["schema_version", "command_id", "issued_at", "expires_at", "sender", "actor", "action", "risk_tier", "payload", "approval"]);
const ACTION_PAYLOAD_KEYS: Record<Action, ReadonlySet<string>> = {
  "calendar.read": new Set(["query", "date"]),
  "briefing.generate": new Set(["topic", "date"]),
  "task.create": new Set(["title", "due_at"]),
  "task.list": new Set(["filter"]),
  "deploy.production": new Set(["target", "branch"]),
  "email.send": new Set(["to", "subject", "body", "attachment"]),
  "files.read.private": new Set(["resource_id", "query"]),
  "dns.change": new Set(["record", "value"]),
  "git.push": new Set(["repository", "branch"]),
  "db.migrate": new Set(["migration_id", "environment"]),
};

export type ValidationCode =
  | "INVALID_ENVELOPE"
  | "INVALID_SCHEMA"
  | "INVALID_ID"
  | "INVALID_SENDER"
  | "ROLE_MISMATCH"
  | "ROLE_DENIED"
  | "ACTION_DENIED"
  | "INVALID_PAYLOAD"
  | "INVALID_TIME"
  | "REPLAYED_COMMAND"
  | "APPROVAL_REQUIRED"
  | "APPROVAL_INVALID";

export class ValidationError extends Error {
  constructor(public readonly code: ValidationCode, message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export interface ValidatorOptions {
  now?: number;
  authenticateSender(senderId: string, actorId: string): Role | null | Promise<Role | null>;
  verifyApproval?(command: CommandEnvelope): boolean | Promise<boolean>;
}

function fail(code: ValidationCode, message: string): never {
  throw new ValidationError(code, message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateJsonValue(value: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return typeof value !== "string" || value.length <= 4096;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.length <= 100 && value.every((entry) => validateJsonValue(entry, depth + 1));
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= 100 && entries.every(([key, child]) => key.length <= 128 && validateJsonValue(child, depth + 1));
}

function parseTimestamp(value: unknown, field: string): number {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value)) {
    return fail("INVALID_TIME", `${field} must be an ISO-8601 timestamp with timezone.`);
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return fail("INVALID_TIME", `${field} is invalid.`);
  return parsed;
}

function validatePayload(action: Action, payload: unknown): Record<string, unknown> {
  if (!isRecord(payload) || !validateJsonValue(payload)) return fail("INVALID_PAYLOAD", "payload must be bounded JSON.");
  const serialized = JSON.stringify(payload);
  if (serialized === undefined || new TextEncoder().encode(serialized).byteLength > MAX_PAYLOAD_BYTES) {
    return fail("INVALID_PAYLOAD", "payload exceeds the 16 KiB limit.");
  }
  const keys = ACTION_PAYLOAD_KEYS[action];
  if (Object.keys(payload).some((key) => !keys.has(key))) return fail("INVALID_PAYLOAD", "payload contains unsupported fields for this action.");
  for (const key of ["title", "query", "topic", "subject", "body", "to", "branch", "target", "resource_id", "repository", "migration_id", "environment", "record", "value", "date", "due_at", "filter", "attachment"]) {
    const value = payload[key];
    if (value !== undefined && (typeof value !== "string" || value.length > 4096)) {
      return fail("INVALID_PAYLOAD", `payload.${key} must be a string of at most 4096 characters.`);
    }
  }
  if (action === "task.create" && (typeof payload.title !== "string" || payload.title.trim().length === 0)) {
    return fail("INVALID_PAYLOAD", "task.create requires a non-empty title.");
  }
  return payload;
}

function parseEnvelope(value: unknown, now: number): CommandEnvelope {
  if (!isRecord(value)) return fail("INVALID_ENVELOPE", "Envelope must be a JSON object.");
  if (Object.keys(value).some((key) => !ENVELOPE_KEYS.has(key))) return fail("INVALID_SCHEMA", "Envelope contains unsupported fields.");
  if (value.schema_version !== "1.0") return fail("INVALID_SCHEMA", "Unsupported schema_version.");
  if (typeof value.command_id !== "string" || !ID_PATTERN.test(value.command_id)) return fail("INVALID_ID", "command_id is missing or invalid.");
  if (seenCommandIds.has(value.command_id) || inFlightCommandIds.has(value.command_id)) return fail("REPLAYED_COMMAND", "command_id has already been seen.");
  if (typeof value.sender !== "object" || !isRecord(value.sender) ||
    Object.keys(value.sender).some((key) => key !== "id") ||
    typeof value.sender.id !== "string" || !ID_PATTERN.test(value.sender.id)) {
    return fail("INVALID_SENDER", "sender.id is missing or invalid.");
  }
  if (!isRecord(value.actor) || Object.keys(value.actor).some((key) => !["id", "role"].includes(key)) ||
    typeof value.actor.id !== "string" || !ID_PATTERN.test(value.actor.id) || !ROLE_TIERS.includes(value.actor.role as Role)) {
    return fail("ROLE_MISMATCH", "actor identity or role is invalid.");
  }
  if (typeof value.action !== "string" || !ACTIONS.includes(value.action as Action)) return fail("ACTION_DENIED", "Action is not allowlisted.");
  const issued = parseTimestamp(value.issued_at, "issued_at");
  const expires = parseTimestamp(value.expires_at, "expires_at");
  if (issued > now + MAX_FUTURE_SKEW_MS || issued < now - MAX_TTL_MS || expires <= now || expires <= issued || expires - issued > MAX_TTL_MS) {
    return fail("INVALID_TIME", "Envelope is stale, expired, or exceeds the five-minute TTL.");
  }
  const action = value.action as Action;
  if (value.risk_tier !== riskForAction(action)) return fail("INVALID_SCHEMA", "risk_tier does not match the action's policy classification.");
  const payload = validatePayload(action, value.payload);
  let approval: CommandEnvelope["approval"];
  if (value.approval !== undefined) {
    if (!isRecord(value.approval) || typeof value.approval.required !== "boolean" ||
      Object.keys(value.approval).some((key) => !["required", "approval_id"].includes(key)) ||
      (value.approval.approval_id !== undefined &&
        (typeof value.approval.approval_id !== "string" || !ID_PATTERN.test(value.approval.approval_id)))) {
      return fail("INVALID_SCHEMA", "approval state is malformed.");
    }
    approval = value.approval.approval_id === undefined
      ? { required: value.approval.required }
      : { required: value.approval.required, approval_id: value.approval.approval_id };
  }
  if (!["READ_ONLY", "STATE_MUTATING", "EXTERNAL_COMMS", "PRIVILEGED"].includes(String(value.risk_tier))) {
    return fail("INVALID_SCHEMA", "risk_tier is invalid.");
  }
  const envelope: CommandEnvelope = {
    schema_version: "1.0",
    command_id: value.command_id,
    issued_at: value.issued_at as string,
    expires_at: value.expires_at as string,
    sender: { id: value.sender.id },
    actor: { id: value.actor.id, role: value.actor.role as Role },
    action,
    risk_tier: value.risk_tier as CommandEnvelope["risk_tier"],
    payload,
    ...(approval === undefined ? {} : { approval }),
  };
  const approvalRequired = APPROVAL_ACTIONS.has(action);
  if (approvalRequired && envelope.approval?.required !== true) return fail("APPROVAL_REQUIRED", "Action requires an explicit approval record.");
  return envelope;
}

export async function validateCommand(value: unknown, options: ValidatorOptions): Promise<CommandEnvelope> {
  const command = parseEnvelope(value, options.now ?? Date.now());
  inFlightCommandIds.add(command.command_id);
  try {
    const authenticatedRole = await options.authenticateSender(command.sender.id, command.actor.id);
    if (!authenticatedRole) return fail("INVALID_SENDER", "Sender could not be authenticated.");
    if (authenticatedRole !== command.actor.role) return fail("ROLE_MISMATCH", "Envelope role does not match the authenticated role.");
    if (!isRoleAuthorized(command.actor.role, command.action)) return fail("ROLE_DENIED", "Role is not authorized for this action.");
    if (APPROVAL_ACTIONS.has(command.action)) {
      if (!options.verifyApproval || !await options.verifyApproval(command)) {
        return fail("APPROVAL_INVALID", "Explicit approval could not be verified.");
      }
    } else if (command.approval?.required === true && (!options.verifyApproval || !await options.verifyApproval(command))) {
      return fail("APPROVAL_INVALID", "Requested approval could not be verified.");
    }
    seenCommandIds.add(command.command_id);
    return command;
  } finally {
    inFlightCommandIds.delete(command.command_id);
  }
}

export function clearReplayCacheForTests(): void {
  seenCommandIds.clear();
  inFlightCommandIds.clear();
}
