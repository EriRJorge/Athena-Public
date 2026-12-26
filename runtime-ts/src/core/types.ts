export const ROLE_TIERS = ["ADMIN", "SPOUSAL", "DEVELOPER", "JUNIOR", "GUEST"] as const;
export type Role = (typeof ROLE_TIERS)[number];

export const ACTIONS = [
  "calendar.read",
  "briefing.generate",
  "task.create",
  "task.list",
  "deploy.production",
  "email.send",
  "files.read.private",
  "dns.change",
  "git.push",
  "db.migrate",
] as const;
export type Action = (typeof ACTIONS)[number];
export type RiskTier = "READ_ONLY" | "STATE_MUTATING" | "EXTERNAL_COMMS" | "PRIVILEGED";
export type ModelRoute = "FAST_CLOUD" | "LOCAL" | "FRONTIER" | "RULE_BASED";

export interface CommandEnvelope {
  schema_version: "1.0";
  command_id: string;
  issued_at: string;
  expires_at: string;
  sender: { id: string };
  actor: { id: string; role: Role };
  action: Action;
  risk_tier: RiskTier;
  payload: Record<string, unknown>;
  approval?: { required: boolean; approval_id?: string };
}

export interface PolicyContext {
  text: string;
  role: Role;
  hour: number;
  action: string;
  riskTier: RiskTier;
  authenticated: boolean;
  tierVerified: boolean;
  external: boolean;
  privateResource: boolean;
  competingTaskCount: number;
}

export type ProtocolCategory = "PRODUCTIVITY" | "SECURITY_OPS" | "EXECUTIVE_COMMS" | "EXTENSION";
export type ProtocolEffect = "ALLOW" | "GATE" | "QUARANTINE" | "WARN" | "LOG";

export interface ProtocolRule {
  id: string;
  name: string;
  category: ProtocolCategory;
  priority: number;
  evaluate(ctx: PolicyContext): boolean;
  effect: ProtocolEffect;
}

export interface ProtocolTrigger {
  id: string;
  name: string;
  category: ProtocolCategory;
  priority: number;
  effect: ProtocolEffect;
}

export interface PolicyDecision {
  outcome: "ALLOWED" | "GATED" | "QUARANTINED" | "DENIED";
  reason: string;
  triggeredProtocols: ProtocolTrigger[];
}

export interface AuditEntry {
  at: string;
  event: string;
  detail: string;
}
