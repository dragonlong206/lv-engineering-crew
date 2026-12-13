## Why

LV can only read tickets from Lark Base. The parent change (Add Jira integration support) adds Jira as a ticket source; this sub-task delivers the Jira data layer: retrieving an issue and synchronizing its data into LV's ticket model, so `lv start` can later consume Jira tickets without touching Jira's REST details.

## What Changes

- Add a standalone Jira REST client module (`src/tools/jira.ts`), mirroring `src/tools/lark.ts`, that takes base URL and credentials as plain parameters (no dependency on config/auth code owned by the sibling sub-ticket).
- Fetch a single issue by key and normalize it into a `JiraTicket` shaped like `LarkTicket` (id, title, description, featureIds, uiDesignRefs, attachments, parentId, rawFields).
- Flatten Jira's Atlassian Document Format (ADF) descriptions to plain text.
- Search issues by JQL (paginated) and refresh/import a set of issues in one call (`syncJiraTickets`), isolating per-issue failures.
- Write back to Jira: move an issue to a named status via transitions, and add a comment.
- Download an issue's attachments into a directory (same posture as `downloadTicketAttachments()` for Lark).

## Capabilities

### New Capabilities
- `jira-ticket-sync`: retrieving Jira issues, normalizing them to LV's ticket model, syncing/refreshing batches, and writing status/comments back.

### Modified Capabilities

## Impact

- New file `src/tools/jira.ts` (no new dependencies; uses global `fetch`).
- No changes to CLI wiring, config schema, or `src/types.ts`; those are owned by the auth/config sub-ticket and the later `lv start` integration.
