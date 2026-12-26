import type { ModelRoute, RiskTier } from "./types";

export interface RoutingInput {
  riskTier: RiskTier;
  sensitive: boolean;
  complexity: "LOW" | "MEDIUM" | "HIGH";
  offlineAvailable?: boolean;
}

export function routeModel(input: RoutingInput): ModelRoute {
  if (input.sensitive) return input.offlineAvailable === false ? "RULE_BASED" : "LOCAL";
  if (input.riskTier === "READ_ONLY" && input.complexity !== "HIGH") return "FAST_CLOUD";
  if (input.complexity === "HIGH") return "FRONTIER";
  return "RULE_BASED";
}
