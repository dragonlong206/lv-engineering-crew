## Purpose

Defines how LV Crew is configured to reach a Jira instance, how it authenticates, and how an engineer validates that setup before Jira ticket features rely on it.

## ADDED Requirements

### Requirement: Jira connection settings
The system SHALL accept an optional `jira` block in `.lv.yaml` with a required `base_url`, a `deployment` of `cloud` or `server` (default `cloud`), and an optional `project_key`. Config loading SHALL fail with a clear error when the block is present but invalid, and SHALL be unaffected when the block is absent.

#### Scenario: Valid jira block
- **WHEN** `.lv.yaml` contains `jira: { base_url: "https://acme.atlassian.net" }`
- **THEN** the loaded config exposes `jira.base_url` and `jira.deployment` equal to `cloud`

#### Scenario: Invalid deployment
- **WHEN** `.lv.yaml` sets `jira.deployment` to a value other than `cloud` or `server`
- **THEN** config loading fails and names the invalid field

#### Scenario: No jira block
- **WHEN** `.lv.yaml` has no `jira` block
- **THEN** config loads as before and Jira is reported as not configured

### Requirement: Jira credentials stay out of committed config
The system SHALL read Jira credentials from `jira_email` and `jira_api_token`, supplied via `.lv.local.yaml` or the `JIRA_EMAIL`/`JIRA_API_TOKEN` environment variables, and SHALL never print the token value.

#### Scenario: Cloud credentials resolved
- **WHEN** `deployment` is `cloud` and both `jira_email` and `jira_api_token` are set
- **THEN** requests carry an HTTP Basic `Authorization` header derived from the email and token

#### Scenario: Server credentials resolved
- **WHEN** `deployment` is `server` and `jira_api_token` is set
- **THEN** requests carry a Bearer `Authorization` header with the token and `jira_email` is not required

#### Scenario: Missing credentials
- **WHEN** a required credential or `jira.base_url` is missing
- **THEN** resolving auth fails with an error listing every missing setting by name, without revealing any secret value

### Requirement: Authenticated Jira requests
The system SHALL provide a single way to issue authenticated JSON requests to the configured Jira REST API, using API v3 for `cloud` and v2 for `server`, and SHALL surface non-2xx responses as errors carrying the HTTP status.

#### Scenario: Successful request
- **WHEN** a request is made to a path under the REST API and Jira responds 200 with JSON
- **THEN** the parsed JSON body is returned

#### Scenario: Rejected request
- **WHEN** Jira responds with a non-2xx status
- **THEN** an error is raised that includes the status code and Jira's error message when available

### Requirement: Setup validation command
The system SHALL provide `lv jira check` that verifies configuration, credentials (by fetching the authenticated user) and, when `jira.project_key` is set, access to that project, printing a pass/fail line per check and exiting non-zero if any check fails.

#### Scenario: Healthy setup
- **WHEN** config and credentials are valid and Jira accepts them
- **THEN** each check prints as passed, the authenticated user is shown, and the command exits 0

#### Scenario: Bad credentials
- **WHEN** Jira responds 401 to the authenticated-user request
- **THEN** the credentials check fails with a hint to verify the email/token, and the command exits non-zero

#### Scenario: Unknown project
- **WHEN** `jira.project_key` is set and Jira responds 404 for it
- **THEN** the project check fails naming the key, and the command exits non-zero

#### Scenario: Jira not configured
- **WHEN** no `jira` block exists
- **THEN** the command fails with a message explaining how to configure Jira, without making any network call
