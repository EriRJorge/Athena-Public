# Productivity Protocol

## Task capture

- Capture a concise title, optional due date, source, and explicit owner.
- Preserve the user's wording when useful; do not silently infer commitments.
- Ask for clarification when the requested outcome, deadline, or assignee is
  materially ambiguous.
- Use stable task IDs and idempotency keys when synchronizing across devices.

## Prioritization

Rank work using user-defined urgency, impact, dependencies, and available time.
Explain the basis for suggestions and leave final prioritization to the user.
Do not treat a model confidence score as a factual guarantee.

## Scheduling

Read availability only from explicitly authorized calendars. Suggest candidate
times before creating or changing an event. Confirm time zone, attendees, and
external invitations before committing. Protect private event details in
summaries and logs.

## Briefings

Generate briefings from approved sources, mark uncertain or stale information,
and include links or source references where available. Keep private content
within its authorized audience. Do not invent events, task state, or
completion.

## Recovery

If synchronization fails, show the last successful sync time and pending
changes. Avoid silent overwrites; resolve conflicts with user input.
