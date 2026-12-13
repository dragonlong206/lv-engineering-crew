## Context

`lv start` talks to a ticket system only through `TicketSource` (`src/integrations/tickets/types.ts`), selected by `createTicketSource()` from `.lv.yaml`'s `ticket_source`. Lark and Jira are the two implementations. Jira's layout is the template: raw REST client (`src/tools/jira.ts`), config/credential resolution and a setup check (`src/integrations/jira/client.ts`, `src/cli/jira.ts`), pure mapping (`jira-mapping.ts`) and the source itself (`jira-ticket-source.ts`). The coupling points to `ticket_source` values are the schema (`TICKET_SOURCES`, the `superRefine` block rule), `createTicketSource()`, `normalizeTicketId()` and key regex in `branch-naming.ts`, and the Lark-only gates in `start.ts` (`selected.kind === "lark"`) and `bootstrap.ts` (`ticket_source !== "lark"`). The CLAUDE.md rule applies: prompts and instructional text live in `src/prompts.ts`; there is no LLM prompt in this change.

Linear differs from Jira: one GraphQL endpoint instead of REST, a personal API key sent as the raw `Authorization` header value (no `Basic`/`Bearer`), issues addressed by identifier (`ENG-123`) which the `issue(id:)` query accepts, workflow states per team with a fixed `type` (`triage`, `backlog`, `unstarted`, `started`, `completed`, `canceled`), descriptions in markdown, and "attachments" that are external links rather than files (uploaded files are embedded in the description on `uploads.linear.app`).

## Goals / Non-Goals

**Goals:**
- Linear as a third `ticket_source` with feature parity with Jira for `lv start`: fetch, attachments, status to started, sub-issues, parent context, label feature IDs, `lv linear check`.
- No change to Lark or Jira behavior; same file layout and naming as Jira.

**Non-Goals:**
- OAuth, webhooks, retry on rate limiting (HTTP 429), writing feature IDs back to Linear.
- Using a Linear Project or Cycle as the feature ID (the Jira Epic mode has no Linear equivalent here).
- Resolving workspace-specific custom views or multiple workspaces.
- Splitting an issue that already has sub-issues differently from any other issue.

## Decisions

1. **Raw `fetch` GraphQL client, no SDK.** A small `linearRequest(creds, query, variables)` in `src/tools/linear.ts` posts JSON to `linear.api_url`, throws on non-2xx or on a GraphQL `errors` array, and adds a `lv linear check` hint on 401. This matches `tools/jira.ts` and avoids a dependency. Alternative: `@linear/sdk`, rejected for size and because only five operations are needed.
2. **Auth header is the raw API key.** Linear personal API keys go in `Authorization: <key>`; a `Bearer` prefix is only for OAuth tokens. Keys starting with `lin_oauth_` are sent with `Bearer`. The key is read from `linear_api_key` or `LINEAR_API_KEY` and never printed.
3. **Issue lookup.** One query by identifier requesting `id identifier title description state { id name type } team { id key } parent { identifier labels { nodes { name } } parent { … } } (five ancestor levels, so `feature_parent_label` can be resolved) labels { nodes { name } } attachments { nodes { url title } }`. A missing issue (GraphQL error or null) becomes an error naming the identifier.
4. **Mapping in a pure module** (`linear-mapping.ts`): `mapLinearIssueToTicket()`, `mapLinearState()` (state `type` to the LV workflow state, with `linear.status_map` by state name taking precedence), and `extractUploadedFiles()` (regex over the description for `https://uploads.linear.app/...`). Mirrors `jira-mapping.ts` and is testable without I/O.
5. **Feature IDs from labels** (default `^F\d+$`, overridable by `linear.feature_id_label_pattern`); `updateFeatureId()` is a no-op, like Jira's label mode. Optionally `linear.feature_parent_label` (e.g. `Feature`) marks feature issues: the nearest issue with that label, the ticket itself first and then up to five ancestors, contributes its identifier (e.g. `LV-2`) as a feature ID; sub-issue creation skips copying that label.
6. **Attachments.** Figma link attachments become `uiDesignRefs`; embedded uploads become `Ticket.attachments` with the URL as `fileToken`, downloaded by `downloadLinearAttachments()` with the API key, using the same file-name sanitizing and de-duplication as `downloadJiraAttachments()` (reuse the helper by extracting it to a shared module if its signature allows, otherwise a small copy kept next to it).
7. **Status.** `updateStatus()` skips issues whose state `type` is already `started`. Otherwise it loads the team's workflow states, picks the first whose name matches a `status_map` entry mapped to `in_dev`, else the first state of type `started`, and calls `issueUpdate(id, { stateId })`. Any failure warns and returns, same posture as Jira.
8. **Sub-issues.** `createLinearSubIssue()` uses `issueCreate(input: { teamId, parentId, title, description, labelIds })`. The parent's label IDs are fetched with the issue so they can be reused. Per-sub-task failures are collected.
9. **Selection and normalization.** Add `linear` to `TICKET_SOURCES` and a `case` to `createTicketSource()` (`kind: 'linear'`); extend the schema refinement for the `linear` block; `normalizeTicketId()` upper-cases for `jira` and `linear`; the Lark-only gates become "kind is not lark". The upper-case key regex in `branch-naming.ts` already matches `ENG-123`.
10. **Jira layout reuse.** Credentials/validation live in `src/integrations/linear/client.ts` (`resolveLinearCredentials()`, `validateLinearSetup()`), the command in `src/cli/linear.ts`, registered as `lv linear check` with the same lazy `import()` shape as `lv jira check`.

## Risks / Trade-offs

- **Cannot be tested against a real Linear workspace here unless an API key is provided**; the plan uses a local mock GraphQL server for scenario checks and a real-workspace run only when a key is available.
- **Uploaded-file detection by URL pattern** may miss files Linear stores elsewhere; they are then ignored, not an error.
- **Label-based feature IDs** need the team to label issues; unlabeled issues fall into the existing LLM feature-matching flow (same as Jira).
- **Custom workflow state names** vary by team; `status_map` is the escape hatch, and the `started` type fallback covers the common case.
- **Rate limits** are not retried (non-goal); a 429 surfaces as an error with Linear's message.

## Open Questions

None blocking. Assumed: Linear Cloud (`api.linear.app`) only, with `linear.api_url` overridable for tests or proxies.
