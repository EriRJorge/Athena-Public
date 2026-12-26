export const ROLE_TIERS = [
  "ADMIN",
  "SPOUSAL",
  "DEVELOPER",
  "JUNIOR",
  "GUEST",
] as const;

export type Role = (typeof ROLE_TIERS)[number];
export type Action = "task.create" | "task.list" | "briefing.generate";

export interface Command {
  schema_version: "1.0";
  command_id: string;
  issued_at: string;
  expires_at: string;
  actor: { id: string; role: Role };
  action: Action;
  payload: Record<string, unknown>;
  approval?: { required?: boolean; approved_by?: string | null };
}

export interface Decision {
  allowed: boolean;
  reason: "permitted" | "unknown_action" | "role_denied" | "approval_required";
}

const ACTION_ROLES: Record<Action, ReadonlySet<Role>> = {
  "task.create": new Set(ROLE_TIERS),
  "task.list": new Set(ROLE_TIERS),
  "briefing.generate": new Set(["ADMIN", "SPOUSAL", "DEVELOPER"]),
};

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && ROLE_TIERS.includes(value as Role);
}

export function validateCommand(value: unknown): Command {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError("Command must be an object.");
  }
  const command = value as Record<string, unknown>;
  if (command.schema_version !== "1.0") {
    throw new TypeError("Unsupported schema_version.");
  }
  if (typeof command.command_id !== "string" || !ID_PATTERN.test(command.command_id)) {
    throw new TypeError("command_id is missing or invalid.");
  }
  if (typeof command.issued_at !== "string" || typeof command.expires_at !== "string") {
    throw new TypeError("Command timestamps are required.");
  }
  const issued = Date.parse(command.issued_at);
  const expires = Date.parse(command.expires_at);
  const now = Date.now();
  if (!Number.isFinite(issued) || !Number.isFinite(expires) || issued > now || now - issued > 300_000 || expires <= now || expires <= issued) {
    throw new TypeError("Command timestamps are invalid, stale, or expired.");
  }
  if (typeof command.actor !== "object" || command.actor === null || Array.isArray(command.actor)) {
    throw new TypeError("actor is required.");
  }
  const actor = command.actor as Record<string, unknown>;
  if (typeof actor.id !== "string" || !ID_PATTERN.test(actor.id) || !isRole(actor.role)) {
    throw new TypeError("actor.id or actor.role is invalid.");
  }
  if (typeof command.action !== "string" || !Object.hasOwn(ACTION_ROLES, command.action)) {
    throw new TypeError("Unknown action.");
  }
  if (typeof command.payload !== "object" || command.payload === null || Array.isArray(command.payload)) {
    throw new TypeError("payload must be an object.");
  }
  if (command.approval !== undefined && (typeof command.approval !== "object" || command.approval === null || Array.isArray(command.approval))) {
    throw new TypeError("approval must be an object.");
  }
  return command as unknown as Command;
}

export function authorize(command: Command, approvalVerified = false): Decision {
  const allowedRoles = ACTION_ROLES[command.action];
  if (!allowedRoles) return { allowed: false, reason: "unknown_action" };
  if (!allowedRoles.has(command.actor.role)) return { allowed: false, reason: "role_denied" };
  if (command.approval?.required && !approvalVerified) {
    return { allowed: false, reason: "approval_required" };
  }
  return { allowed: true, reason: "permitted" };
}

export interface CommandHandler {
  (command: Command): Promise<unknown>;
}

export interface ApprovalVerifier {
  (command: Command): Promise<boolean>;
}

export async function processCommand(
  input: unknown,
  handler: CommandHandler,
  verifyApproval?: ApprovalVerifier,
): Promise<{ command_id: string; decision: Decision; result?: unknown }> {
  const command = validateCommand(input);
  const approvalVerified =
    command.approval?.required === true && verifyApproval !== undefined
      ? await verifyApproval(command)
      : false;
  const decision = authorize(command, approvalVerified);
  if (!decision.allowed) return { command_id: command.command_id, decision };
  const result = await handler(command);
  return { command_id: command.command_id, decision, result };
}
