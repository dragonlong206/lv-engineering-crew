## Context

`TicketSource` (`src/integrations/tickets/types.ts`) already abstracts fetch/attachments/write-backs, and both `createLarkTicketSource` and `createJiraTicketSource` implement it. What remains Lark-specific: `ConfigSchema.lark` is required; `start.ts` calls `createLarkTicketSource` and then `source.getAccessToken()` + `syncFeatureToLarkTable()` (not part of `TicketSource`); `src/cli/bootstrap.ts` and `src/tools/lark.ts` read `config.lark` directly.

## Goals / Non-Goals

**Goals:** pick the source from config; let Jira-only repos load config; keep Lark behavior byte-for-byte unchanged by default; expose Jira mapping options.

**Non-Goals:** a Jira Features-table equivalent; creating Jira sub-tickets (stays "not supported"); using both sources in one repo; OAuth.

## Decisions

- **`ticket_source` plus `superRefine`, not a discriminated union.** `ConfigSchema` keeps its flat shape (env-var merging and the `.lv.local.yaml` bridge rely on it); a `superRefine` adds the "block required for selected source" errors. Alternative (discriminated union on `ticket_source`) would force restructuring existing keys.
- **`lark` becomes optional in the type; a `requireLarkConfig(config)` helper narrows it.** Existing Lark call sites (`bootstrap.ts`, `tools/lark.ts`) use the helper so the compiler flags any unguarded access. Alternative (keep `lark` required with a dummy default) would hide misconfiguration.
- **Factory `createTicketSource(config)` returns `TicketSource` and, for Lark, the existing handle.** `start.ts` narrows with a `kind` discriminator (`{ kind: 'lark', source: LarkTicketSourceHandle } | { kind: 'jira', source }`) so the Lark Features-table sync only runs for the Lark kind, rather than adding Lark methods to the generic interface.
- **Jira mapping options live under `jira:`** (`status_map`, `feature_id_field`, `ui_design_field`) and are translated once in `createJiraTicketSource` into `JiraMappingConfig`/`JiraFieldMapping`.
- **Default stays `lark`** so no existing `.lv.yaml` needs editing.

## Risks / Trade-offs

- Making `lark` optional touches several call sites → the type system surfaces them; `npx tsc --noEmit` is the gate.
- `bootstrap.ts` Lark sync should no-op for Jira → guard on `ticket_source` and `features_table_id`.
- Jira-only repos get no feature record sync; feature IDs come from labels/custom field → documented.
