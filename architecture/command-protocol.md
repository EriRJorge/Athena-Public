# Command Protocol

## Envelope

Commands are UTF-8 JSON objects. The minimum illustrative envelope is:

```json
{
  "schema_version": "1.0",
  "command_id": "cmd-example-0001",
  "issued_at": "2026-01-01T12:00:00Z",
  "expires_at": "2026-01-01T12:05:00Z",
  "actor": {
    "id": "user-example-01",
    "role": "DEVELOPER"
  },
  "action": "task.create",
  "payload": {
    "title": "Review the project plan"
  },
  "approval": {
    "required": false,
    "approved_by": null
  }
}
```

Example values are fictional. In a deployed system, the authenticated
principal is authoritative; never trust a client-supplied role or
`approved_by` field without server-side verification.

## Validation

An ingress implementation must:

1. Enforce a maximum body size and strict UTF-8 JSON parsing.
2. Require supported schema version, bounded identifiers, and UTC timestamps.
3. Reject expired commands, excessive clock skew, duplicates, and unknown
   fields where the selected schema requires strictness.
4. Validate action-specific payload fields and reject arbitrary executable
   content, paths, URLs, and embedded credentials.
5. Authenticate the caller independently of the envelope and resolve roles
   from a trusted identity store.
6. Apply authorization and approval policy before dispatch.

## Roles and policy

Available role tiers are `ADMIN`, `SPOUSAL`, `DEVELOPER`, `JUNIOR`, and
`GUEST`. Roles are generic labels, not identities. The policy engine maps each
role to a minimum set of allowed actions. Deny by default; narrower scopes
should be granted per integration and resource.

Potentially consequential actions (sending messages, changing schedules,
unlocking or controlling devices, spending money, deleting data) require a
fresh, explicit approval bound to the exact action and payload.

## Responses

Every accepted or rejected request should produce a status with `command_id`,
`correlation_id`, state, timestamp, and a machine-readable error code when
rejected. Responses should not echo sensitive payloads or credentials.

## Idempotency

Use `command_id` as an idempotency key within a defined retention window.
Persist the final result before acknowledging a non-idempotent operation.
Retries with the same key and same content return the prior result; the same
key with different content is rejected.
