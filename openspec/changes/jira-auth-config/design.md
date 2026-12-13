## Context

Config is a zod `ConfigSchema` (`src/types.ts`) merged from `.lv.yaml`, `.lv.local.yaml` and env; secrets are top-level lowercase keys that `loadConfig()` bridges into `process.env` (`lark_app_id` → `LARK_APP_ID`). Lark HTTP lives in `src/tools/lark.ts`; ticket abstractions in `src/integrations/tickets/`. Sibling sub-tickets (lookup/sync, mapping) are developed in parallel and need only an authenticated way to call Jira. See proposal.md.

## Goals / Non-Goals

**Goals:**
- Small, clearly named public API in one module that siblings import.
- Support Jira Cloud (email + API token) and Server/Data Center (PAT).
- A command to validate the setup.

**Non-Goals:**
- Ticket lookup, status sync, field mapping, `TicketSource` implementation (sibling tickets).
- Choosing a ticket source per repo or making `lark:` optional.
- OAuth 2.0 (3LO) flows.

## Decisions

1. **Config shape: nested non-secret `jira:` block + flat secret keys.** Mirrors `lark:` + `lark_app_id`/`lark_app_secret`, so the env bridge and `.lv.local.yaml` convention work unchanged. Alternative: nest credentials under `jira:` — rejected, it would defeat the committed/local split and the env override.
2. **`deployment: cloud | server` selects both auth scheme and API version** (Basic + v3 vs Bearer + v2), instead of separate auth/version knobs. Two real-world combos cover nearly all installs; fewer knobs, fewer invalid combinations.
3. **Built-in `fetch`, no SDK.** Node 18+ already required; only a handful of endpoints are needed and siblings can call `jiraRequest` for the rest. Alternative: `jira.js` — extra dependency and surface for little gain.
4. **Resolve credentials from config first, then `process.env`.** The existing env override only applies to keys already present in `.lv.local.yaml`, so reading `JIRA_*` directly makes env-only setups (CI) work.
5. **Errors are typed** (`JiraConfigError` listing missing settings, `JiraApiError` with `status`) so siblings can branch on them and `lv jira check` can give targeted hints.
6. **`lv jira check` is a subcommand group (`lv jira <sub>`)**, leaving room for siblings to add subcommands without touching this one's shape.

Public API (`src/integrations/jira/client.ts`): `isJiraConfigured(config)`, `resolveJiraAuth(config)` → `{ baseUrl, apiVersion, headers }`, `jiraRequest<T>(config, path, init?)`, `validateJiraSetup(config)` → `{ ok, checks[] }`, `JiraConfigError`, `JiraApiError`.

## Risks / Trade-offs

- [API token in `Authorization` header could leak in logs] → never log headers or token; errors include only status/message.
- [`lark:` still required, so Jira-only repos can't load config yet] → documented as out of scope; a later ticket-source selector sub-ticket makes it optional.
- [Cloud vs Server differences beyond auth/version (e.g. user identity fields)] → validation only reads `displayName`/`name` defensively.
- [No test framework] → scenarios verified by a scripted run against a local mock HTTP server (see tasks).
