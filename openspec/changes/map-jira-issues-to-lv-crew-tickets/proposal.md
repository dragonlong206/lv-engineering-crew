## Why

LV Crew needs to treat Jira issues as tickets (parent: "Add Jira integration support"). Auth/config and lookup/sync are separate sub-tickets; this one defines how a Jira issue's fields and status translate into LV's existing `Ticket` model and workflow states, so the other pieces have one agreed mapping to call.

## What Changes

- Add a pure, self-contained module `src/integrations/tickets/jira-mapping.ts` with its own types: a minimal Jira issue shape, `JiraMappingConfig`, `mapJiraIssueToTicket()`, `mapJiraStatus()` and `mapWorkflowStateToJiraStatuses()`.
- Define LV workflow states (`todo | in_dev | in_review | done | cancelled`) and a default Jira status-category/name mapping, overridable via config.
- Convert Jira's description (plain text or Atlassian Document Format) to plain text, and map attachments, parent link, project key, UI design refs and feature IDs (from labels or a configurable custom field).
- No changes to `src/types.ts`, `start.ts` or any other shared file; wiring into config/`TicketSource` is left to the sibling sub-tickets.

## Capabilities

### New Capabilities
- `jira-ticket-mapping`: mapping from Jira issues and statuses to LV's `Ticket` model and workflow states, with configurable field and status mapping.

### Modified Capabilities

## Impact

- New file `src/integrations/tickets/jira-mapping.ts` (type-only import of `Ticket`). No runtime dependencies, no network I/O, no behaviour change to existing commands.
