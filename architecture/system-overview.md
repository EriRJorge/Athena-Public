# System Overview

## Intent

A.T.H.E.N.A. is a modular assistant framework, not a single privileged
autonomous process. Its goal is to turn user intent into auditable,
policy-governed work across devices while preserving user control.

## Logical components

1. **Clients** — trusted, enrolled device or web clients submit signed or
   authenticated commands. Client identity is not inferred from a display name.
2. **Ingress** — accepts a versioned envelope, applies size and schema limits,
   assigns a correlation ID, and rejects stale or replayed requests.
3. **Policy engine** — checks identity, role, action scope, risk, and approval
   requirements before any adapter is invoked.
4. **Orchestrator** — decomposes permitted requests into bounded tasks, applies
   timeouts, and tracks state transitions.
5. **Model router** — selects a provider based on data classification, task
   capability, and configured policy. It is advisory and never grants access.
6. **Adapters** — isolate calendar, task, messaging, and device integrations
   behind narrow interfaces with scoped credentials.
7. **Audit and status** — records decisions and lifecycle metadata while
   minimizing sensitive content.

## Trust boundaries

Clients, model providers, external services, and local adapters are separate
trust zones. Validate all inputs at each boundary. Treat model output,
integration responses, filenames, and network messages as untrusted. Never
allow model-generated text to become executable code or an authorization
decision.

## Command lifecycle

`received -> validated -> authorized -> awaiting_approval (when required) ->
queued -> running -> succeeded | failed | expired | cancelled`

Every transition should be idempotent and attributable to a request. Retries
must use an idempotency key and must not repeat non-idempotent side effects.

## Availability and failure behavior

- Fail closed when identity, policy, or approval state cannot be verified.
- Bound queue depth, payload size, retries, and execution time.
- Keep health reporting separate from user-content logging.
- Provide cancellation and a manual disable switch for each integration.
- Use a durable queue and encrypted storage before deploying beyond a local
  demonstration.

## Current implementation boundary

The Python watcher is a local intake demonstration: it validates JSON against
a small allowlist and writes a decision record. The TypeScript package provides
a typed in-process authorization core. Neither includes authentication,
persistence, model calls, or integration execution.
