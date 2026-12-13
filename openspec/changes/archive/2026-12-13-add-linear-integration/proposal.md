## Why

`lv start` reads tickets from Lark Base or, since v0.2.0, Jira. Teams that track work in Linear still have to paste ticket text into `lv start --description`, losing the ticket link, status write-back, attachments and parent context. Linear is the other common ticket system named in the parent ticket, and the `ticket_source` selector and `TicketSource` interface already exist, so adding it is now a contained change.

## What Changes

- Add `linear` as a third value of `.lv.yaml`'s `ticket_source` (`lark` | `jira` | `linear`); `lark` stays the default and existing Lark and Jira repos are unaffected.
- Add an optional `linear:` config block (`team_key`, `status_map`, `feature_id_label_pattern`, `api_url`) and a `linear_api_key` credential (from `.lv.local.yaml` or `LINEAR_API_KEY`); the block is required only when `ticket_source` is `linear`.
- Add `lv linear check`, validating configuration, the API key (authenticated viewer) and, when `team_key` is set, access to that team.
- Add a `LinearTicketSource` implementing `TicketSource`:
  - fetch an issue by identifier (`ENG-123`) through Linear's GraphQL API and map it to the source-agnostic `Ticket` (title, markdown description, parent, team);
  - feature IDs from labels matching `F\d+` (or `linear.feature_id_label_pattern`);
  - Linear link attachments that point to Figma become UI design references; files uploaded into the description (`uploads.linear.app`) become downloadable attachments;
  - `updateStatus()` moves the issue to a started-type workflow state of its team (honoring `linear.status_map`), skipping issues already started;
  - `createSubtickets()` creates Linear sub-issues under the parent, inheriting its labels;
  - `updateFeatureId()` is a no-op (feature IDs live in labels).
- Normalize Linear identifiers (`eng-1` becomes `ENG-1`) before branch and state lookup, like Jira keys; extend branch matching so the upper-case team key plus number is recognized as the ticket ID.
- Skip Lark-only steps (Features-table sync) for Linear, exactly as for Jira.
- Document setup in `docs/guides/configuration.md`, `docs/guides/ticket-systems.md`, the README and the sample config files.

## Capabilities

### New Capabilities
- `linear-auth-config`: Linear connection settings, credentials, authenticated GraphQL requests and the `lv linear check` command.
- `linear-ticket-source`: how a Linear issue maps to the `Ticket` model and how `lv start` reads and writes back to Linear (status, sub-issues, attachments, feature IDs, parent).

### Modified Capabilities
- `lv-start/ticket-source-selection`: `ticket_source` accepts `linear`, and the selected source's config block rule and Lark-only step skipping extend to it.

## Impact

- Code: `src/types.ts` (config schema, `TICKET_SOURCES`), `src/integrations/tickets/create-ticket-source.ts` (new case), new `src/integrations/tickets/linear-ticket-source.ts`, `linear-mapping.ts`, `src/tools/linear.ts` (GraphQL client), `src/integrations/linear/client.ts` and `src/cli/linear.ts` plus a `linear check` command in `src/index.ts`; small changes to `src/engine/branch-naming.ts` (`normalizeTicketId`, key regex) and the `ticket_source !== 'lark'` guards.
- Config: new optional `linear:` block, `linear_api_key`; `.lv.yaml`/`.lv.local.yaml.sample` examples.
- Docs: configuration guide, ticket-systems guide, README, lv-start feature docs.
- Dependencies: none new (Node's built-in `fetch`); Linear's API is GraphQL over HTTPS.
- No change to Lark or Jira behavior.
