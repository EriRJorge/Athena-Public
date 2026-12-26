# Extension Protocol

## Adapter contract

Each extension should declare:

- Stable name and version
- Actions and payload schemas it supports
- Required role scopes and data classifications
- Whether an operation is read-only, reversible, or consequential
- Timeout, retry, idempotency, and cancellation behavior
- Data sent to third parties and retention behavior

## Implementation requirements

1. Validate all inbound and outbound data at the adapter boundary.
2. Use least-privilege credentials and never return secrets to the orchestrator.
3. Make read-only operations the default; require approval for side effects.
4. Bound requests and responses; sanitize errors before logging.
5. Support idempotency for writes, explicit timeouts, and safe cancellation.
6. Unit-test authorization denials, malformed payloads, provider failures, and
   duplicate requests.
7. Document deployment, credential rotation, data retention, and removal.

## Model providers

Provider adapters must declare supported task classes, data handling,
retention, and geographic constraints. The router chooses a provider only
within configured policy. A provider response cannot grant a role, approve a
command, or bypass an adapter's permission checks.

## Device integrations

Use an isolated gateway with narrow commands and validated state. Do not expose
raw shell, arbitrary network requests, or unrestricted device-control APIs to
the model. Include a manual disable mechanism and test physical safety
constraints independently.
