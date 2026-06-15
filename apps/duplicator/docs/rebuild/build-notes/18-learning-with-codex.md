# 18. Learning With Codex

## Goal

Use Codex as a senior pair programmer without losing your own understanding of the system.

## Core Rule

Do not ask Codex to "build the app." Ask it to build one documented vertical slice at a time.

## Per-Feature Workflow

1. Write or read the build note.
2. Ask Codex to explain the intended flow before editing.
3. Ask Codex to list expected files and why.
4. Let Codex implement the slice.
5. Run tests.
6. Ask Codex to walk through the code path.
7. Update docs with anything learned.
8. Commit the slice.

## Prompt Template

```txt
Use <build-note-path> as the task brief.

Before editing:
- summarize the feature in plain English
- list the files you expect to touch
- identify security and data-flow risks

Then implement only this slice.

After editing:
- run the listed checks
- explain how the request enters the app, what validates it, what data it reads/writes, and what it returns
- list remaining risks or follow-up tasks
```

## Questions To Ask After Every API

- What is the route contract?
- Who can call it?
- What validates the request?
- What DB tables does it read/write?
- What BigCommerce APIs does it call?
- What AppEvent/AuditEvent does it create?
- What happens on failure?
- What test proves the behavior?

## Questions To Ask After Every UI

- What API contracts does it depend on?
- What state is local and what state is server-owned?
- What happens on 401, 403, 409, and 500?
- What is hidden for locked features?
- What is still enforced server-side?

## Questions To Ask After Every Shared Package

- Which apps will use this?
- What is the public API?
- What should remain private?
- What test proves the package contract?
- What would make this package too app-specific?

## Red Flags

- Codex edits unrelated files without explaining why.
- A React component calls BigCommerce directly.
- A protected route does not use `protectedAction()`.
- A route has no API contract.
- A feature has no registry entry.
- A DB write has no request ID or audit/event trail.
- A job step has no idempotency story.
- A failure cannot be explained to support.

## Best Learning Habit

After every completed slice, write a short note:

```md
## What I Built

## Why It Exists

## Request/Data Flow

## Security Rules

## Tests

## Things I Still Do Not Understand
```

This creates your own implementation manual while the app is being built.

