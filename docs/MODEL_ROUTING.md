# Model Routing

## Purpose

Model routing selects a permitted provider for a task. It is not
authorization: the policy engine makes the access decision, and each adapter
enforces its own scope.

## Suggested decision sequence

1. Classify input data and identify whether a model is needed at all.
2. Remove unnecessary identifiers and minimize context.
3. Filter configured providers by data handling, retention, region, and
   capability constraints.
4. Apply task-specific quality, latency, and cost preferences to the remaining
   eligible providers.
5. Record provider/model identifiers and timing without copying prompts or
   responses into general logs.
6. Validate output against a typed result schema and treat it as untrusted.

## Routing policy matrix

| Task | Preferred handling | Example policy |
| --- | --- | --- |
| Classification of public text | Eligible hosted or local model | Low-latency, bounded input |
| Drafting internal notes | Approved provider or local model | No unrelated personal context |
| Sensitive schedule or message analysis | Local model by default | Hosted use only with explicit policy |
| Secret, credential, or passcode processing | Do not send to a model | Redact or reject |
| Authorization or approval decision | Deterministic policy only | Never delegate to model |

## Resilience and safety

Set request and token limits, per-provider timeouts, bounded retries, and
circuit breakers. A fallback provider must meet the same or stricter data
policy; do not silently route sensitive inputs to a less trusted provider.
Surface degraded mode and allow the user to cancel.

The scaffold ships no provider SDK, API key, or default endpoint. Keep all
provider configuration external and use fictional placeholders in committed
examples.
