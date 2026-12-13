# linear-auth-config Specification

## Purpose
Defines how LV Crew is configured to reach Linear, how it authenticates, and how an engineer validates that setup before Linear ticket features rely on it.

## Requirements

### Requirement: Linear connection settings
The system SHALL accept an optional `linear` block in `.lv.yaml` with optional `team_key`, `status_map`, `feature_id_label_pattern`, `feature_parent_label` and `api_url` (default `https://api.linear.app/graphql`). Config loading SHALL fail with a clear error when the block is present but invalid, and SHALL be unaffected when the block is absent.

#### Scenario: Valid linear block
- **WHEN** `.lv.yaml` contains `linear: { team_key: "ENG" }`
- **THEN** the loaded config exposes `linear.team_key` equal to `ENG` and `linear.api_url` equal to the default

#### Scenario: Invalid status map value
- **WHEN** `linear.status_map` maps a state name to a value that is not one of `todo`, `in_dev`, `in_review`, `done`, `cancelled`
- **THEN** config loading fails and names the invalid field

#### Scenario: No linear block
- **WHEN** `.lv.yaml` has no `linear` block
- **THEN** config loads as before and Linear is reported as not configured

### Requirement: Linear credentials stay out of committed config
The system SHALL read the Linear API key from `linear_api_key`, supplied via `.lv.local.yaml` or the `LINEAR_API_KEY` environment variable, and SHALL never print the key.

#### Scenario: Key resolved
- **WHEN** `linear_api_key` is set
- **THEN** requests carry it in the `Authorization` header as Linear expects for a personal API key

#### Scenario: Missing key
- **WHEN** no API key is configured
- **THEN** resolving credentials fails with an error naming `linear_api_key` and `LINEAR_API_KEY`, without revealing any secret value

### Requirement: Authenticated Linear requests
The system SHALL provide a single way to issue authenticated GraphQL requests to the configured Linear API and SHALL surface HTTP failures and GraphQL `errors` as errors carrying Linear's message, never including the API key.

#### Scenario: Successful query
- **WHEN** a query is sent and Linear responds with `data`
- **THEN** the `data` object is returned

#### Scenario: GraphQL error
- **WHEN** Linear responds 200 with an `errors` array
- **THEN** an error is raised that includes the first error message

#### Scenario: Rejected key
- **WHEN** Linear responds 401
- **THEN** an error is raised that includes the status and a hint to run `lv linear check`

### Requirement: Setup validation command
The system SHALL provide `lv linear check` that verifies configuration, credentials (by fetching the authenticated viewer) and, when `linear.team_key` is set, access to that team, printing a pass or fail line per check and exiting non-zero if any check fails.

#### Scenario: Healthy setup
- **WHEN** config and key are valid and Linear accepts them
- **THEN** each check prints as passed, the viewer name is shown, and the command exits 0

#### Scenario: Bad key
- **WHEN** Linear rejects the key
- **THEN** the credentials check fails with a hint to verify `linear_api_key`, and the command exits non-zero

#### Scenario: Unknown team
- **WHEN** `linear.team_key` is set and no team with that key is visible
- **THEN** the team check fails naming the key, and the command exits non-zero

#### Scenario: Linear not configured
- **WHEN** no `linear` block exists
- **THEN** the command fails with a message explaining how to configure Linear, without making any network call
