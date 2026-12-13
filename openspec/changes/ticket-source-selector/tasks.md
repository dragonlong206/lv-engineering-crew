## 1. Config schema

- [x] 1.1 Add `ticket_source` (`lark|jira`, default `lark`), make `lark` optional, add `status_map`/`feature_id_field`/`ui_design_field` to `JiraConfigSchema`, and a `superRefine` requiring the selected source's block; verify with a scratch script covering the 3 config scenarios (Jira-only loads, missing lark errors, missing jira errors, unknown value errors) and `npx tsc --noEmit` surfacing every unguarded `config.lark` use.
- [x] 1.2 Add `requireLarkConfig(config)` and use it in `src/cli/bootstrap.ts` and `src/tools/lark.ts` call sites; verify `npx tsc --noEmit` passes.

## 2. Source factory

- [x] 2.1 Add `createTicketSource(config)` in `src/integrations/tickets/` returning a `{ kind, source }` union; verify it returns the Lark source by default and the Jira source for `ticket_source: jira`.
- [x] 2.2 Pass `status_map`, `feature_id_field`, `ui_design_field` from config into the mapping in `jira-ticket-source.ts`; verify with the mock-server script that a custom feature field and status map take effect.

## 3. lv start wiring

- [x] 3.1 Replace `createLarkTicketSource` in `src/cli/start.ts` with the factory and run the Lark-only Features-table sync only for the Lark kind; verify with a mock-Jira scratch repo that `lv start` completes with no Lark credentials and no Lark call.
- [x] 3.2 Guard the Lark sync in `src/cli/bootstrap.ts` for Jira repos; verify `lv bootstrap <id> --new-feature` works in a Jira-only repo.

## 4. Docs and verification

- [x] 4.1 Document `ticket_source` and the new `jira.*` keys in `docs/guides/configuration.md`; verify the section matches the schema.
- [x] 4.2 Run `npx tsc --noEmit` and `npm run build`, then run `openspec validate ticket-source-selector`; verify all pass and an unchanged Lark config still loads.
