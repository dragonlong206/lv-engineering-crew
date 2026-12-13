## Why

LV Crew only knows Lark Base as a ticket system. Parent ticket "Add Jira integration support" needs Jira lookup/sync and mapping, and both need a shared, validated way to know *where* Jira is and *who* LV is talking to as. This foundation sub-ticket lands connection settings, credential handling and a setup check first, so the sibling sub-tickets build on one small API instead of each inventing their own.

## What Changes

- Add an optional `jira:` block to `.lv.yaml` (`base_url`, `deployment`, optional `project_key`) validated by the config schema.
- Add Jira credentials as top-level `.lv.local.yaml` keys (`jira_email`, `jira_api_token`), following the existing `lark_app_id`/`lark_app_secret` convention, so they stay out of committed config and can be overridden by env vars.
- Add a small Jira client module that resolves auth (Basic email+API token for Jira Cloud, Bearer personal access token for Jira Server/Data Center), builds authenticated requests, and reports clear errors for missing config and failed HTTP calls.
- Add `lv jira check`, which validates the setup end to end (config present, credentials accepted, optional project reachable) and prints a pass/fail checklist.
- Document the new config in `docs/guides/configuration.md`.
- Existing Lark-based behavior is unchanged; `lark:` stays required for now (selecting a ticket source is out of scope).

## Capabilities

### New Capabilities
- `jira-auth-config`: Jira connection settings, credential resolution, authenticated request building, and the `lv jira check` validation command.

### Modified Capabilities

## Impact

- `src/types.ts` (new `JiraConfigSchema`, `jira`, `jira_email`, `jira_api_token` on `ConfigSchema`)
- New `src/integrations/jira/client.ts`, new `src/cli/jira.ts`, `src/index.ts` (command wiring)
- `docs/guides/configuration.md`
- No new dependencies (uses built-in `fetch`).
