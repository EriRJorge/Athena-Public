import { ROLE_TIERS } from "../core/types";
import type { Role } from "../core/types";
import { simulateRequest } from "../core/simulator";

const ANSI = {
  reset: "\u001b[0m",
  bold: "\u001b[1m",
  green: "\u001b[32m",
  yellow: "\u001b[33m",
  red: "\u001b[31m",
  cyan: "\u001b[36m",
  dim: "\u001b[2m",
} as const;

function usage(): never {
  console.error('Usage: npm run cli -- [--role ADMIN] [--hour 14] "command text"');
  process.exit(2);
}

function parseArgs(args: string[]): { role: Role; hour: number; text: string } {
  let role: Role = "ADMIN";
  let hour = new Date().getHours();
  const positional: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--role") {
      const next = args[index + 1];
      if (!next || !ROLE_TIERS.includes(next as Role)) usage();
      role = next as Role;
      index += 1;
    } else if (arg === "--hour") {
      const next = args[index + 1];
      const parsed = Number(next);
      if (!next || !Number.isInteger(parsed) || parsed < 0 || parsed > 23) usage();
      hour = parsed;
      index += 1;
    } else if (arg?.startsWith("--")) {
      usage();
    } else if (arg !== undefined) {
      positional.push(arg);
    }
  }
  const text = positional.join(" ").trim();
  if (!text) usage();
  return { role, hour, text };
}

function colorFor(outcome: string): string {
  if (outcome === "ALLOWED") return ANSI.green;
  if (outcome === "GATED") return ANSI.yellow;
  return ANSI.red;
}

function main(): void {
  const input = parseArgs(process.argv.slice(2));
  const result = simulateRequest(input);
  const tint = colorFor(result.decision.outcome);
  console.log(`${ANSI.bold}${ANSI.cyan}A.T.H.E.N.A. ァ :${ANSI.reset} ${tint}${ANSI.bold}${result.decision.outcome}${ANSI.reset}`);
  console.log(`${ANSI.dim}Role${ANSI.reset} ${input.role}  ${ANSI.dim}Simulated hour${ANSI.reset} ${String(input.hour).padStart(2, "0")}:00`);
  console.log(`${ANSI.dim}Request${ANSI.reset} ${input.text}`);
  console.log(`${ANSI.dim}Reason${ANSI.reset} ${result.decision.reason}`);
  console.log(`${ANSI.dim}Model route${ANSI.reset} ${result.modelRoute}`);
  console.log(`${ANSI.dim}Protocols${ANSI.reset} ${result.decision.triggeredProtocols.map((protocol) => protocol.id).join(", ") || "none"}`);
  console.log(`\n${ANSI.bold}AUDIT JSON${ANSI.reset}`);
  console.log(JSON.stringify({
    command_id: result.envelope.command_id,
    decision: result.decision,
    model_route: result.modelRoute,
    audit_log: result.auditLog,
  }, null, 2));
}

main();
