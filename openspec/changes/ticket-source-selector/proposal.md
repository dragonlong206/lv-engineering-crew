## Why

`lv start` is hard-wired to Lark: `src/cli/start.ts` calls `createLarkTicketSource()` directly and `ConfigSchema` requires a `lark:` block. A Jira `TicketSource` now exists (`createJiraTicketSource()`), but nothing can select it, and a Jira-only repo cannot even load its config.

## What Changes

- Add a top-level `ticket_source: lark | jira` setting to `.lv.yaml` (default `lark`, so existing repos are unaffected).
- Make the `lark:` block optional in the schema; require it (with a clear error naming the missing block) when `ticket_source` is `lark`, and require the `jira:` block when it is `jira`.
- Add a `createTicketSource(config)` factory that returns the Lark or Jira source, and use it in `lv start` instead of the direct Lark call.
- Skip the Lark-only steps in `lv start` (Features-table sync, tenant-token reuse) gracefully when the source is Jira.
- Add optional `jira.status_map`, `jira.feature_id_field` and `jira.ui_design_field`, passed through to the Jira source's mapping.
- Document the new keys in `docs/guides/configuration.md`.

## Capabilities

### New Capabilities
- `lv-start/ticket-source-selection`: how `ticket_source` chooses the ticket system `lv start` reads from and writes back to, the config validation that goes with it, and which Lark-only steps are skipped for Jira.

### Modified Capabilities

## Impact

- `src/types.ts` (schema: `ticket_source`, optional `lark`, new `jira.*` keys), `src/cli/start.ts`, `src/cli/bootstrap.ts` and `src/tools/lark.ts` callers of `config.lark`, `src/integrations/tickets/` (new factory, Jira source options), `docs/guides/configuration.md`.
- No new dependencies. Existing Lark repos behave identically.
