## 1. Config schema

- [x] 1.1 Add `JiraConfigSchema` and `jira`, `jira_email`, `jira_api_token` to `ConfigSchema` in `src/types.ts`; verify `npx tsc --noEmit` passes. Covers scenarios: Valid jira block, Invalid deployment, No jira block.

## 2. Jira client

- [x] 2.1 Create `src/integrations/jira/client.ts` with `isJiraConfigured`, `resolveJiraAuth`, `JiraConfigError`; verify via scripted check that Cloud yields Basic, Server yields Bearer, and missing settings are all listed without secret values. Covers: Cloud credentials resolved, Server credentials resolved, Missing credentials.
- [x] 2.2 Add `jiraRequest` and `JiraApiError`; verify against a local mock server for 200 JSON and non-2xx with message. Covers: Successful request, Rejected request.
- [x] 2.3 Add `validateJiraSetup` (myself + optional project check); verify against the mock server for 200, 401 and project 404. Covers: Healthy setup, Bad credentials, Unknown project.

## 3. CLI

- [x] 3.1 Add `src/cli/jira.ts` (`runJiraCheck`) and wire `lv jira check` in `src/index.ts`; verify exit code 0/non-zero and the "not configured" message with `npm run dev -- jira check`. Covers: Healthy setup, Bad credentials, Unknown project, Jira not configured.

## 4. Docs and verification

- [x] 4.1 Document the `jira:` block and credentials in `docs/guides/configuration.md`; verify the section renders and matches the schema.
- [x] 4.2 Run `npx tsc --noEmit` and `npm run build`; verify both succeed.
- [x] 4.3 Run the mock-server scripted verification for every scenario above and record any scenario not covered.
