# Network and Data Schema

## Reference topology

```text
[Enrolled clients]
        | authenticated, encrypted transport
        v
[API / ingress] ---> [Policy + approval service] ---> [Task queue]
                              |                           |
                              v                           v
                       [Audit store]              [Orchestrator]
                                                          |
                         +--------------------------------+----------------+
                         v                                v                v
                  [Model router]                 [Service adapters] [Device gateway]
```

The diagram describes a future deployment target, not services included in
this scaffold. Keep device networks isolated from public ingress. Use outbound
connections from a broker where possible; do not expose device control ports.

## Command envelope

The canonical shape is documented in
[`command-protocol.md`](command-protocol.md). Envelopes carry identifiers,
timestamps, an actor role, a constrained action name, and a JSON payload.
Production transports must additionally bind the envelope to an authenticated
principal and protect it in transit.

## Data handling classes

| Class | Example | Handling |
| --- | --- | --- |
| Public | Help text, non-sensitive preferences | May be sent to approved services |
| Internal | Task metadata, availability | Minimize, scope, and retain briefly |
| Sensitive | Messages, schedules, device state | Local processing by default; explicit provider policy |
| Secret | Credentials, access tokens, passcodes | Secret manager only; never prompt, log, or commit |

Classification is metadata, not a substitute for policy. Default unknown
content to the most restrictive applicable class.

## Transport and persistence requirements

- Use authenticated TLS for service traffic and authenticated encryption at
  rest for persisted personal data.
- Rotate scoped credentials and keep them out of command payloads.
- Store only required status metadata in general-purpose logs.
- Use per-record retention and deletion rules; do not make the audit stream a
  copy of user content.
- Validate schema version, timestamp skew, nonce/idempotency key, payload size,
  and actor permissions at ingress.

## Placeholder policy

Examples use reserved names such as `device-example-01`,
`https://api.example.invalid`, and `FOLDER_ID_PLACEHOLDER`. Replace them only
in private, environment-specific configuration. No actual account identifiers
or network addresses are required by this scaffold.
