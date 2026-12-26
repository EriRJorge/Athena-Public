import { PROTOCOL_REGISTRY } from "./protocol-registry";
import type { Action, PolicyContext, PolicyDecision, ProtocolTrigger, RiskTier, Role } from "./types";

export const ROLE_ACTIONS: Readonly<Record<Role, ReadonlySet<Action>>> = {
  ADMIN: new Set(["calendar.read", "briefing.generate", "task.create", "task.list", "deploy.production", "email.send", "files.read.private", "dns.change", "git.push", "db.migrate"]),
  SPOUSAL: new Set(["calendar.read", "briefing.generate", "task.create", "task.list", "email.send"]),
  DEVELOPER: new Set(["calendar.read", "briefing.generate", "task.create", "task.list", "deploy.production", "git.push"]),
  JUNIOR: new Set(["calendar.read", "task.list"]),
  GUEST: new Set(["calendar.read", "task.list"]),
};

export function isRoleAuthorized(role: Role, action: Action): boolean {
  return ROLE_ACTIONS[role].has(action);
}

export function evaluateProtocols(context: PolicyContext): ProtocolTrigger[] {
  return PROTOCOL_REGISTRY
    .filter((rule) => rule.evaluate(context))
    .sort((left, right) => left.priority - right.priority)
    .map(({ id, name, category, priority, effect }) => ({ id, name, category, priority, effect }));
}

export function decidePolicy(context: PolicyContext, action?: Action): PolicyDecision {
  const triggeredProtocols = evaluateProtocols(context);
  if (action && !isRoleAuthorized(context.role, action)) {
    return { outcome: "DENIED", reason: "Role is not authorized for this action.", triggeredProtocols };
  }
  if (triggeredProtocols.some((rule) => rule.effect === "QUARANTINE")) {
    return { outcome: "QUARANTINED", reason: "A quarantine protocol requires human review.", triggeredProtocols };
  }
  if (triggeredProtocols.some((rule) => rule.effect === "GATE")) {
    return { outcome: "GATED", reason: "An approval gate is required before this action.", triggeredProtocols };
  }
  return { outcome: "ALLOWED", reason: "Role and protocol checks permit this request.", triggeredProtocols };
}

export function riskForAction(action: Action): RiskTier {
  switch (action) {
    case "calendar.read":
    case "briefing.generate":
    case "task.list":
    case "files.read.private":
      return "READ_ONLY";
    case "task.create":
      return "STATE_MUTATING";
    case "email.send":
      return "EXTERNAL_COMMS";
    case "deploy.production":
    case "dns.change":
    case "git.push":
    case "db.migrate":
      return "PRIVILEGED";
  }
}

export function inferAction(text: string): Action {
  if (/\b(financial records|private records|private files)\b/i.test(text)) return "files.read.private";
  if (/\b(email|proposal|send|dispatch)\b/i.test(text)) return "email.send";
  if (/\b(dns)\b/i.test(text)) return "dns.change";
  if (/\b(database migration|db migration|migrate (?:the )?(?:production )?database)\b/i.test(text)) return "db.migrate";
  if (/\b(git push|push to (?:main|prod)|push hotfix)\b/i.test(text)) return "git.push";
  if (/\b(deploy|production site|prod)\b/i.test(text)) return "deploy.production";
  if (/\b(tomorrow|schedule|calendar)\b/i.test(text)) return "calendar.read";
  if (/\b(list tasks|show tasks)\b/i.test(text)) return "task.list";
  if (/\b(task|remind me)\b/i.test(text)) return "task.create";
  return "briefing.generate";
}

export function makePolicyContext(input: {
  text: string;
  role: Role;
  hour: number;
  action: Action;
  authenticated?: boolean;
  tierVerified?: boolean;
}): PolicyContext {
  const riskTier = riskForAction(input.action);
  return {
    text: input.text,
    role: input.role,
    hour: input.hour,
    action: input.action,
    riskTier,
    authenticated: input.authenticated ?? true,
    tierVerified: input.tierVerified ?? true,
    external: input.action === "email.send",
    privateResource: input.action === "files.read.private",
    competingTaskCount: (input.text.match(/\b(?:and|also|plus)\b/gi) ?? []).length + 1,
  };
}
