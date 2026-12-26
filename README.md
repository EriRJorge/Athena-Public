# A.T.H.E.N.A.

**Autonomous Task & Heuristic Execution Network Assistant** is a reference architecture and modular framework for a privacy-conscious, multi-device AI chief of staff. Designed around strict zero-trust principles, it decouples command intake, policy evaluation, heuristic model routing, multimodal capabilities, and hardware/API integrations so every layer can be audited, tested, and replaced independently.

> **Portfolio Scaffold:** This repository is a safe architectural foundation, not a production autonomous agent. The included Python watcher validates local command envelopes and writes policy decisions; it does not execute arbitrary system actions, contact external AI providers, or control live hardware out of the box.

---

## Core Architectural Principles

- **Human-in-the-loop authority:** Low-risk queries run automatically, while consequential actions (financial transactions, external communications, physical device actuation, file mutations) require explicit out-of-band or cryptographic human approval.
- **Least privilege & role tiers:** Agents and devices operate under strict role-based access control (RBAC) with an explicit action allowlist—anything not explicitly permitted is denied by default.
- **Local-first by default:** Core validation, routing logic, and audit logging run completely offline with zero mandatory cloud dependencies.
- **Inspectable & deterministic operations:** Every intake event, policy check, and routing decision emits minimal, structured JSON audit logs for full traceability.
- **Replaceable integrations:** LLM providers, voice interfaces, messaging bridges, and IoT/device controllers live behind narrow, typed interfaces to prevent vendor lock-in.

---

## System Architecture

```mermaid
flowchart TD
    A["Intake Surface (CLI / Voice / Mobile / File Drop)"] --> B["Intake Watcher (Normalizes Envelope & Checks TTL)"]
    B --> C["Policy Core (RBAC, Allowlist & Risk Tier)"]
    C -->|Denied| D["Log & Reject"]
    C -->|Gated| E["Hold for Human Approval"]
    C -->|Allowed| F["Heuristic Router (Local LLM vs. Cloud vs. Script)"]
    F --> G["Adapter Layer (Workspace / Photos / Multimodal / Local OS)"]
    G --> H["Audit Log & Layered Memory Hub"]

```

---

## Capabilities & Intended Feature Set

### 1. Multi-Device Command Intake & Normalization

- **Unified Command Envelope:** Ingests requests from CLI terminals, mobile companion apps, local voice wake-word listeners, webhooks, or watched directories and normalizes them into a single, schema-validated JSON envelope.
- **Context Enrichment:** Attaches originating device metadata, user role tier, timestamp, and Time-To-Live (TTL) expiration windows before passing commands downstream.

### 2. Zero-Trust Policy & Guardrail Engine

- **Envelope Verification:** Validates sender identity, structural schema, payload bounds, and command freshness (rejecting expired or replayed payloads).
- **Risk Classification & Approval Gates:** Categorizes incoming intents by risk level (`READ_ONLY`, `STATE_MUTATING`, `EXTERNAL_COMMS`, `PRIVILEGED`). High-risk actions pause in a `PENDING_APPROVAL` queue until confirmed via a trusted secondary channel.
- **Prompt-Injection Isolation:** Treats external data (emails, web scrapes, third-party API responses) as untrusted input—never allowing model outputs to invoke privileged tools directly without passing back through the deterministic policy core.

### 3. Heuristic Model Routing

- **Task-Aware Dispatch:** Evaluates task complexity, privacy sensitivity, and latency requirements to route workloads to the right backend:
- _Sensitive / Offline tasks_ → Local SLMs/LLMs (e.g., via Ollama or `llama.cpp`)
- _Routine classification & formatting_ → Fast, low-cost cloud models
- _Deep synthesis, code generation & multi-step reasoning_ → Frontier reasoning models

- **Fallback & Degradation:** Gracefully degrades to local rule-based heuristics if external APIs are unreachable or rate-limited.

### 4. Chief-of-Staff Workflows (Via Adapters)

Once connected to user-supplied integration adapters, A.T.H.E.N.A. coordinates:

- **Executive Triage & Communications:** Summarizing priority inbox threads, drafting context-aware replies for approval, and filtering notification noise.
- **Schedule & Time Orchestration:** Detecting calendar conflicts, proposing focus blocks, and assembling daily briefings with travel, weather, and task context.
- **Knowledge & Workspace Management:** Indexing local Markdown notes, searching project repositories, and generating structured status reports or meeting briefs.
- **System & Environment Automation:** Triggering sandboxed local scripts, monitoring service health, and managing workstation or smart-home states within strict allowlists.

---

## Gemini Ecosystem Integration & Multimodal Capabilities

When deployed on top of the **Gemini** ecosystem (such as **Gemini Helium** on the web and mobile), A.T.H.E.N.A. extends beyond text into full multimodal and Workspace orchestration:

### Interaction Modes

- **Chat Mode:** Real-time conversational reasoning, brainstorming, coding, and media generation.
- **Task Mode:** Autonomous multi-step planning and tool execution across supported Workspace and web tools while keeping the user in control.
- **Gemini Live (Mobile):** Natural, interruptible voice conversations on Android and iOS, paired with live **camera sharing**, **screen sharing**, **image/file discussion**, and **YouTube video discussion**.

### Multimodal Generation & Analysis

- **Text, Code & Documents:** Long-context reasoning across large codebases, PDFs, and multi-file projects, plus creation/editing of Google Docs, Sheets, Slides, PDFs, DOCX, XLSX, CSV, Markdown, and interactive web apps.
- **Images (`Nano Banana 3`):** Text-to-image generation, image editing, composition, and style transfer.
- **Video & GIFs (`Omni`):** Text-to-video with native audio cues, clip extensions, frame-to-frame transitions, reference-image consistency, and looping animated GIFs.
- **Music (`Lyria 3`):** 30-second high-fidelity tracks from text, image, or video prompts with control over tempo, genre, and mood (SynthID watermarked).
- **Live Research & Discovery:** Real-time web search, YouTube discovery, Google Maps lookups, and streaming availability checks.

### Google Drive, Photos & Personal Intelligence

All personal data access is **permission-gated** and retrieved on demand rather than blindly indexed:

- **Google Drive & Workspace:** Semantic file search, reading full documents and comments, organizing folders, uploading/copying files, and managing command queues (e.g., `ATHENA_Network` docs and `ATHENA_Commands` payloads for `watcher.py`).
- **Google Photos:** Pulling visual context—dates, locations, labeled people, and past events—to ground answers in real memories and trips.
- **Personal Intelligence:** Targeted, consent-based retrieval across **Gmail, Calendar, Drive, Photos, Search, YouTube, Maps, Contacts, Gemini chat history, and device messages** to provide accurate, personalized answers.
- **Granular Consent:** Individual third-party extensions and MCP integrations can be enabled or disabled anytime in settings; unauthorized connectors remain blocked by default.

---

## Memory & Learning Architecture

A.T.H.E.N.A. does **not** retrain underlying neural network weights from user conversations. Instead, continuity and adaptation run through a four-layer memory model:

1. **Active Context Window:** Working memory containing the current conversation thread for immediate reasoning.
2. **Explicit Saved Memory:** Persistent rules, personas, relationships, and operational directives explicitly saved by the user (editable or deletable at any time).
3. **Long-Term & Short-Term Memory:** Distilled facts, recurring habits, active projects, and recent conversation summaries pulled automatically from consented Google activity and chat history.
4. **External Reference Hub:** Versioned external documents and logs (such as `ATHENA_Network` Google Docs and `sync_log`) that synchronize state, protocols, and decisions across Prime and Satellite instances outside of chat memory.

---

## Sopheclian Neural Mode (Experimental Memory Engine)

The optional SNM adapter models associative memory as a spatial graph: concepts
co-activated together drift closer, build weighted links, and may coalesce into
macro-nodes. The A.T.H.E.N.A. runtime keeps its standard in-memory store as the
default; select **SNM · Experimental** in the console to inspect its memory
hits. The Python prototype and standalone offline visualizer are documented in
the [SNM guide](snm/README.md) and [visualizer](snm/visualizer.html).

---

## Repository Map

| Path                                                             | Purpose                                                                                  |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [`architecture/`](https://www.google.com/search?q=architecture/) | System boundaries, network topology, trust zones, and command envelope specs             |
| [`protocols/`](https://www.google.com/search?q=protocols/)       | Standard operating procedures, approval workflows, and adapter extension guidelines      |
| [`engine/`](https://www.google.com/search?q=engine/)             | Python file-based intake watcher, schema validator, and example local configuration      |
| [`runtime-ts/`](https://www.google.com/search?q=runtime-ts/)     | Strongly-typed TypeScript policy engine, RBAC evaluator, and command-processing core     |
| [`docs/`](https://www.google.com/search?q=docs/)                 | Setup instructions, threat models, security considerations, and model-routing heuristics |
| [`examples/`](https://www.google.com/search?q=examples/)         | Fictional command envelopes, policy decision records, and structured audit logs          |

---

## Quick Start

### TypeScript Console, CLI, and Tests

Requires **Node.js 20+**. From the repository root:

```powershell
cd runtime-ts
npm install
```

Start the dark-mode web console:

```powershell
npm run dev
```

The console is a **local simulation**: it evaluates policy and displays a
pipeline trace, but does not call model providers, send messages, or modify
systems. Use the role selector, simulated clock, or five scenario presets to
inspect allow, gate, denial, and quarantine outcomes.

Evaluate a command from the CLI:

```powershell
npm run cli -- --role ADMIN --hour 14 "Deploy production site"
```

Run the TypeScript build and Vitest suite:

```powershell
npm run build
npm test
```

### Python Intake Watcher

Requires **Python 3.11+**. Copy `engine/config.example.json` to a private local
config, set local inbox/outbox/archive directories, and start the watcher:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python .\engine\watcher.py --config .\engine\config.local.json
```

The watcher validates incoming JSON envelopes and writes policy decisions; it
does not execute requested actions. See the
[Setup Guide](https://www.google.com/search?q=docs/SETUP_GUIDE.md) for details.

---

## Command Envelope & Validation

See [`examples/sample_cmd.json`](https://www.google.com/search?q=examples/sample_cmd.json) for the full documented command schema. Every receiver and adapter in the A.T.H.E.N.A. ecosystem must enforce six non-negotiable checks before acting on a payload:

1. **Sender Authenticity:** Verify the originating device or surface identifier.
2. **Role Authorization:** Confirm the sender's role tier permits the requested action.
3. **Action Allowlist:** Reject any action verb not explicitly registered in the policy manifest.
4. **Payload Schema:** Enforce strict type and boundary validation on all arguments.
5. **Temporal Validity:** Check `issued_at` and `expires_at` timestamps to prevent replay attacks.
6. **Approval State:** Confirm explicit human sign-off for any action flagged as consequential.

> _Rule of thumb: Never treat a connected device, webhook, or LLM response as trusted authorization._

---

## Security & Privacy

- **Sanitized Reference Data:** All IDs, URLs, tokens, and identities in this repository are fictional placeholders.
- **Credential Hygiene:** Never commit API keys, private messages, real household/device names, access codes, personal email addresses, or private cloud resource identifiers.
- **Local Isolation:** Keep `config.local.json`, active inbox/outbox queues, and runtime audit logs excluded via `.gitignore`.
- **Pre-Integration Review:** Read [Security & Operations](https://www.google.com/search?q=protocols/security-and-ops.md) before wiring any adapter to live credentials or external networks.

---

## Project Status & Roadmap

This repository is an extensible portfolio reference. To keep the base installation completely safe to inspect and run, the following components are **intentionally unimplemented**:

- Live cloud LLM provider adapters
- Physical smart-home or OS-level device actuation
- Cryptographic identity enrollment & key management
- Persistent database storage & multi-node deployment manifests

Do not expose the local file watcher to an untrusted network or deploy it as an unattended executor without implementing proper authentication and sandboxing.

---

## License

Released under the **MIT License**. See `LICENSE` for details.

```

```
