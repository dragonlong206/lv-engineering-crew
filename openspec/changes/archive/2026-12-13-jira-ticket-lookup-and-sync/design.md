## Context

`src/tools/lark.ts` is the only ticket source; it exposes `fetchTicket`, `updateTicketStatus`, `downloadTicketAttachments` as plain async functions taking credentials as parameters. A sibling sub-ticket builds Jira auth/config/validation in parallel, so this module must not depend on it or edit shared files (`src/types.ts`). See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- A self-contained `src/tools/jira.ts` whose `JiraTicket` is structurally compatible with `LarkTicket` so later wiring is a mapping, not a rewrite.
- No new dependencies.

**Non-Goals:**
- Config schema, credential loading, validation, CLI wiring, `lv start` changes.
- Creating Jira issues (sub-task splitting) or Jira-side feature records.

## Decisions

- **REST API v3 with global `fetch`**: matches lark.ts style; no SDK. Alternative (jira.js) adds a dependency and hides the API.
- **Credentials as a `JiraCredentials` object `{ baseUrl, email?, token }`**: Basic when `email` present (Jira Cloud), Bearer otherwise (Data Center PAT). Integrates later by passing whatever the config sub-ticket resolves.
- **Search via `POST /rest/api/3/search/jql` with `nextPageToken`**: the legacy `/search` endpoint is removed on Cloud. Pagination loop with optional `limit`.
- **ADF flattened to text by a small recursive walker** (paragraphs/headings/lists → lines, hardBreak → newline, mention/inlineCard → text/url). Plain string descriptions (v2-style or Data Center) pass through.
- **Status via transitions**: `GET /issue/{key}/transitions`, match by transition name or `to.name`, then `POST`. Jira has no direct status set.
- **Errors**: `Jira API error <status> for <what>: <body excerpt>`; never include the Authorization header.
- **Batch sync returns `{ tickets, failures }`** rather than throwing, like the non-fatal posture of Lark write-backs.
- **Field mapping is by caller-supplied field ids** (e.g. `customfield_10050`), mirroring Lark's configurable columns; defaults: none for feature IDs/UI design, native `parent` for parent.

## Risks / Trade-offs

- [Cloud vs Data Center API differences] → v3 is Cloud; Data Center needs `/rest/api/2`. `apiVersion` option (`'3' | '2'`, default `'3'`) and the search path falls back to `/search` for v2.
- [Unverified against a live Jira] → covered by a scripted mock-server verification; live check deferred to integration.
- [Rate limiting (429)] → surfaced as an error with status; no retry logic in this change.
