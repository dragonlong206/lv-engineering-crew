## 1. Config and credentials

- [x] 1.1 In `src/types.ts` add `linear` to `TICKET_SOURCES`, a `LinearConfigSchema` (`team_key`, `status_map` using the same LV state enum as Jira, `feature_id_label_pattern`, `api_url` default `https://api.linear.app/graphql`), the optional `linear` block and `linear_api_key` on `ConfigSchema`, and the "linear block required when ticket_source is linear" refinement. Covers `linear-auth-config` scenarios "Valid linear block", "Invalid status map value", "No linear block" and `ticket-source-selection` scenarios "Unknown value", "Missing linear block", "Linear-only repo".
- [x] 1.2 Add `src/integrations/linear/client.ts` with `resolveLinearCredentials(config)` (reads `linear_api_key` / `LINEAR_API_KEY`, never prints it, names every missing setting) and `validateLinearSetup(config)` returning the per-check results. Covers "Key resolved", "Missing key", "Healthy setup", "Bad key", "Unknown team", "Linear not configured".
- [x] 1.3 Add `src/cli/linear.ts` (`runLinearCheck()`) and register `lv linear check` in `src/index.ts` with the same lazy-import shape as `lv jira check`.

## 2. Linear API client and mapping

- [x] 2.1 Add `src/tools/linear.ts` with `linearRequest()` (GraphQL POST, raw key or `Bearer` for OAuth tokens, throws on non-2xx and on `errors`, 401 hint to run `lv linear check`) and `fetchLinearIssue(identifier)`. Covers "Successful query", "GraphQL error", "Rejected key", "Issue not found".
- [x] 2.2 Add `src/integrations/tickets/linear-mapping.ts` with `mapLinearIssueToTicket()`, `mapLinearState()` and `extractUploadedFiles()`. Covers "Basic issue mapped", "Missing optional fields", "Default pattern", "Custom pattern", "Figma link", "Uploaded file".
- [x] 2.3 Add `downloadLinearAttachments()` to `src/tools/linear.ts` (API key auth, sanitized and de-duplicated names, per-file failures). Covers "Uploaded file" download and "Download failure".

## 3. LinearTicketSource

- [x] 3.1 Add `src/integrations/tickets/linear-ticket-source.ts` implementing `fetch`, `downloadAttachments`, no-op `updateFeatureId`, `updateStatus` and `createSubtickets`. Add `updateLinearIssueState()` and `createLinearSubIssue()` to `src/tools/linear.ts`. Covers "Issue not started", "Already started", "Update fails", "Sub-issues created", "One failure", "New feature allocated".
- [x] 3.2 Add the `linear` case to `createTicketSource()` and extend `SelectedTicketSource` with `kind: 'linear'`.

## 4. lv start integration

- [x] 4.1 Generalize `normalizeTicketId()` to upper-case for `linear` as well as `jira`, and make the Lark-only gates in `src/cli/start.ts` and `src/cli/bootstrap.ts` apply to any non-Lark source. Covers "Linear start completes without Lark" and "Linear selected".
- [x] 4.2 Confirm `matchBranch()` resolves `feature/ENG-123-summary` to `ENG-123` and that `lv start`/`lv resume` with a lower-case identifier find the existing branch.

## 5. Docs and samples

- [x] 5.1 Document Linear in `docs/guides/configuration.md`, `docs/guides/ticket-systems.md` and `README.md`, and add commented examples to `.lv.yaml` and `.lv.local.yaml.sample`.

## 6. Verification

- [x] 6.1 Run `npx tsc --noEmit` and `npm run build`.
- [x] 6.2 Write a scratch script that runs a local mock Linear GraphQL server and exercises every scenario named above (the repo has no automated test framework, so scenarios are checked by script rather than by introducing one); run `lv linear check` and `lv start ENG-1` end to end against it, including a no-`lark:` config.
- [x] 6.3 Regress Lark-only and Jira configs: they load and behave as before.
- [x] 6.5 Add `linear.feature_parent_label`: nearest labelled issue (self, then ancestors) supplies a feature ID; sub-issues do not inherit that label. Covers "Feature ID from a feature-labelled issue" scenarios.
- [x] 6.4 If a Linear API key is available, run `lv linear check` and `lv start` against a real workspace and remove any issues the test created.
