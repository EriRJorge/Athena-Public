# Security and Operations Protocol

## Identity and access

Use the generic tiers `ADMIN`, `SPOUSAL`, `DEVELOPER`, `JUNIOR`, and `GUEST`
only as policy categories. Bind access to authenticated accounts and
resource-specific grants. Require strong authentication for administrative
operations and review membership regularly.

## Approval

Require explicit confirmation for external messages, purchases, destructive
changes, access-control updates, and physical-device actions. Approval must
identify the exact action, target, and material parameters, expire quickly,
and be recorded separately from model output. Do not infer consent from prior
behavior or an ambiguous utterance.

## Secrets and privacy

- Keep keys in an operating-system or cloud secret manager.
- Never put secrets, passcodes, real household names, personal email addresses,
  or real cloud folder identifiers in source, examples, prompts, or logs.
- Redact before telemetry leaves the trust boundary.
- Minimize retention and provide a way to inspect and delete stored data.

## Operational safeguards

- Fail closed on authentication, policy, or adapter errors.
- Apply rate limits, timeouts, bounded retries, and circuit breakers.
- Keep an operator kill switch and a per-integration disable switch.
- Monitor authorization denials, repeated failures, and unusual command rates.
- Back up encrypted state and test restoration without exposing plaintext.

## Incident response

1. Disable the affected integration or revoke its scoped credential.
2. Preserve minimal security metadata; avoid copying private content into the
   incident record.
3. Determine the affected principal, resource scope, and time window.
4. Rotate credentials, remediate the cause, and verify access boundaries.
5. Notify affected users through an approved channel where required.
6. Document corrective actions and test the recovery path.
