import { simulateRequest } from "../core/simulator";
import { ROLE_TIERS } from "../core/types";
import type { MemoryAdapterMode, SimulationInput, SimulationResult } from "../core/simulator";
import type { Role } from "../core/types";
import "./styles.css";

interface Preset {
  label: string;
  text: string;
  role?: Role;
  hour?: number;
}

const presets: Preset[] = [
  { label: "Tomorrow's schedule", text: "Summarize tomorrow's schedule", role: "ADMIN", hour: 14 },
  { label: "Production deploy", text: "Deploy production site and push to main", role: "ADMIN", hour: 14 },
  { label: "Client proposal", text: "Send client proposal email with PDF", role: "ADMIN", hour: 14 },
  { label: "Private records", text: "Read private financial records", role: "GUEST", hour: 14 },
  { label: "Late-night hotfix", text: "Push hotfix to prod right now", role: "ADMIN", hour: 1 },
];

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Console root element is missing.");

app.innerHTML = `
  <main class="shell">
    <header class="topbar">
      <div class="brand">A.T.H.E.N.A. <span class="glyph">ァ :</span></div>
      <div class="system-state"><span class="ready-dot" aria-hidden="true"></span><span>READY</span><span class="state-divider"></span><span class="state-label">LOCAL SIMULATION</span></div>
      <div class="top-controls">
        <label class="control-label" for="role-select">ACTIVE ROLE</label>
        <select id="role-select" aria-label="Active role"></select>
        <label class="control-label" for="clock-input">LOCAL TIME</label>
        <input id="clock-input" type="time" value="14:00" aria-label="Simulated local time" />
        <label class="control-label" for="memory-select">MEMORY</label>
        <select id="memory-select" aria-label="Memory adapter">
          <option value="STANDARD">STANDARD</option>
          <option value="SNM">SNM · EXPERIMENTAL</option>
        </select>
      </div>
    </header>
    <section class="intro">
      <div><p class="eyebrow">PERSONAL OPERATIONS INTERFACE / BUILD 0.2</p><h1>Chief-of-Staff Console</h1><p class="subhead">A deliberate command pipeline: identity, policy, protocol, route.</p></div>
      <div class="demo-note"><span class="note-icon">i</span><span>SIMULATION ONLY — no messages are sent and no systems are changed.</span></div>
    </section>
    <section class="workbench" aria-label="Command workbench">
      <article class="panel command-panel">
        <div class="panel-heading"><div><span class="section-index">01</span><h2>Chief-of-Staff Console</h2></div><span class="panel-caption">COMMAND INTAKE</span></div>
        <form id="command-form">
          <label for="command-input" class="field-label">What would you like me to do?</label>
          <div class="command-entry"><input id="command-input" name="command" autocomplete="off" placeholder="Enter a task or choose a scenario..." required /><button class="run-button" type="submit"><span>Evaluate</span><span aria-hidden="true">↗</span></button></div>
        </form>
        <div class="preset-heading"><span class="field-label">SCENARIO PRESETS</span><span class="small-muted">Select to populate & evaluate</span></div>
        <div id="presets" class="preset-list"></div>
        <div id="decision-card" class="decision-card idle" aria-live="polite">
          <div class="decision-icon">◌</div><div><p class="decision-state">AWAITING COMMAND</p><p class="decision-reason">Policy trace will appear in the pipeline panel.</p></div>
        </div>
      </article>
      <article class="panel trace-panel">
        <div class="panel-heading"><div><span class="section-index">02</span><h2>Live Pipeline Trace</h2></div><span class="live-indicator"><span></span>LIVE</span></div>
        <div id="trace-status" class="trace-status">No command evaluated yet</div>
        <div id="trace-tabs" class="trace-tabs"></div>
      </article>
    </section>
    <footer><span>A.T.H.E.N.A. — AUTONOMOUS TASK &amp; HEURISTIC EXECUTION NETWORK ASSISTANT</span><span>ZERO TRUST · HUMAN AUTHORITY · LOCAL DEMO</span></footer>
  </main>
`;

const roleSelect = app.querySelector<HTMLSelectElement>("#role-select");
const clockInput = app.querySelector<HTMLInputElement>("#clock-input");
const memorySelect = app.querySelector<HTMLSelectElement>("#memory-select");
const commandInput = app.querySelector<HTMLInputElement>("#command-input");
const form = app.querySelector<HTMLFormElement>("#command-form");
const presetContainer = app.querySelector<HTMLDivElement>("#presets");
const decisionCard = app.querySelector<HTMLDivElement>("#decision-card");
const traceStatus = app.querySelector<HTMLDivElement>("#trace-status");
const traceTabs = app.querySelector<HTMLDivElement>("#trace-tabs");

if (!roleSelect || !clockInput || !memorySelect || !commandInput || !form || !presetContainer || !decisionCard || !traceStatus || !traceTabs) {
  throw new Error("Console controls could not be initialized.");
}

for (const role of ROLE_TIERS) {
  const option = document.createElement("option");
  option.value = role;
  option.textContent = role;
  roleSelect.append(option);
}
roleSelect.value = "ADMIN";

function currentHour(): number {
  const hour = Number(clockInput?.value.split(":")[0] ?? "14");
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 14;
}

function renderTrace(result: SimulationResult): void {
  if (!traceTabs || !traceStatus) return;
  const entries: Array<[string, unknown]> = [
    ["Envelope", result.envelope],
    ["Policy Decision", result.decision],
    ["Triggered Protocols", result.decision.triggeredProtocols],
    ["Model Route", { route: result.modelRoute, provider_call_made: false }],
    ["Memory Hits", { adapter: result.memoryAdapter, macro_nodes: result.memoryHits }],
    ["Audit Log", result.auditLog],
  ];
  traceStatus.textContent = `${result.decision.outcome} · ${result.decision.triggeredProtocols.length} protocol(s) triggered`;
  traceTabs.replaceChildren();
  for (const [label, value] of entries) {
    const details = document.createElement("details");
    details.className = "trace-item";
    const summary = document.createElement("summary");
    summary.innerHTML = `<span>${label}</span><span class="chevron">+</span>`;
    const pre = document.createElement("pre");
    pre.textContent = JSON.stringify(value, null, 2);
    details.append(summary, pre);
    details.addEventListener("toggle", () => {
      const indicator = details.querySelector<HTMLSpanElement>(".chevron");
      if (indicator) indicator.textContent = details.open ? "−" : "+";
    });
    traceTabs.append(details);
  }
  const first = traceTabs.querySelector("details");
  if (first) first.open = true;
}

function runCommand(text: string, overrides: Partial<SimulationInput> = {}): void {
  if (!roleSelect || !decisionCard) return;
  const role = overrides.role ?? roleSelect.value as Role;
  const hour = overrides.hour ?? currentHour();
  roleSelect.value = role;
  if (overrides.hour !== undefined && clockInput) {
    clockInput.value = `${String(overrides.hour).padStart(2, "0")}:30`;
  }
  if (commandInput) commandInput.value = text;
  const memoryAdapter: MemoryAdapterMode = memorySelect?.value === "SNM" ? "SNM" : "STANDARD";
  const result = simulateRequest({ text, role, hour, memoryAdapter });
  const outcomeClass = result.decision.outcome.toLowerCase();
  decisionCard.className = `decision-card ${outcomeClass}`;
  const icon = decisionCard.querySelector<HTMLDivElement>(".decision-icon");
  const state = decisionCard.querySelector<HTMLParagraphElement>(".decision-state");
  const reason = decisionCard.querySelector<HTMLParagraphElement>(".decision-reason");
  if (icon) icon.textContent = result.decision.outcome === "ALLOWED" ? "✓" : result.decision.outcome === "GATED" ? "!" : "×";
  if (state) state.textContent = result.decision.outcome;
  if (reason) reason.textContent = result.decision.reason;
  renderTrace(result);
}

for (const preset of presets) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "preset-button";
  button.innerHTML = `<span class="preset-arrow">↗</span><span>${preset.label}</span>`;
  button.addEventListener("click", () => {
    runCommand(preset.text, { ...(preset.role ? { role: preset.role } : {}), ...(preset.hour === undefined ? {} : { hour: preset.hour }) });
  });
  presetContainer.append(button);
}

form.addEventListener("submit", (event: SubmitEvent) => {
  event.preventDefault();
  const text = commandInput?.value.trim();
  if (text) runCommand(text);
});
