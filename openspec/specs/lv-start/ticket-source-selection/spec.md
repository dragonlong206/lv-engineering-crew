## Purpose
Lets a repo choose which ticket system `lv start` reads tickets from and writes status back to, so Jira-only repos can run the same flow as Lark repos.

## Requirements

### Requirement: ticket_source selects the ticket system
`lv start` SHALL use the ticket system named by `.lv.yaml`'s `ticket_source` (`lark`, `jira` or `linear`). When the key is absent it SHALL default to `lark`.

#### Scenario: Default is Lark
- **WHEN** `.lv.yaml` has a `lark:` block and no `ticket_source`
- **THEN** `lv start <ticket-id>` fetches the ticket from Lark exactly as before

#### Scenario: Jira selected
- **WHEN** `ticket_source: jira` and a valid `jira:` block with credentials are configured
- **THEN** `lv start <ticket-id>` fetches the issue from Jira and the change's `state.yaml` records its key, title and description

#### Scenario: Linear selected
- **WHEN** `ticket_source: linear` and a valid `linear:` block with a `linear_api_key` are configured
- **THEN** `lv start <ticket-id>` fetches the issue from Linear and the change's `state.yaml` records its identifier, title and description

#### Scenario: Unknown value
- **WHEN** `ticket_source` is not one of `lark`, `jira` or `linear`
- **THEN** config loading fails with an error listing the allowed values

### Requirement: The selected source's config block is required
Config loading SHALL fail with an error naming the missing block when the selected source's block is absent, and SHALL NOT require the other sources' blocks.

#### Scenario: Jira-only repo
- **WHEN** `ticket_source: jira`, a `jira:` block exists, and there is no `lark:` block
- **THEN** config loads successfully

#### Scenario: Linear-only repo
- **WHEN** `ticket_source: linear`, a `linear:` block exists, and there are no `lark:` or `jira:` blocks
- **THEN** config loads successfully

#### Scenario: Missing lark block
- **WHEN** `ticket_source` is `lark` (or unset) and there is no `lark:` block
- **THEN** config loading fails with an error saying the `lark` block is required

#### Scenario: Missing jira block
- **WHEN** `ticket_source: jira` and there is no `jira:` block
- **THEN** config loading fails with an error saying the `jira` block is required

#### Scenario: Missing linear block
- **WHEN** `ticket_source: linear` and there is no `linear:` block
- **THEN** config loading fails with an error saying the `linear` block is required

### Requirement: Lark-only steps are skipped for Jira
When the source is Jira or Linear, `lv start` SHALL skip syncing feature records to the Lark Features table, and SHALL complete the rest of the flow (branching, `state.yaml`, feature docs, status update).

#### Scenario: Jira start completes without Lark
- **WHEN** a Jira-sourced `lv start` runs with no Lark credentials configured
- **THEN** no Lark API call is made and the start finishes successfully

#### Scenario: Linear start completes without Lark
- **WHEN** a Linear-sourced `lv start` runs with no Lark credentials configured
- **THEN** no Lark API call is made and the start finishes successfully

### Requirement: Jira field mapping is configurable
The `jira:` block SHALL accept optional `status_map` (Jira status name to LV workflow state), `feature_id_field` and `ui_design_field` (custom field ids), and the Jira source SHALL apply them when mapping issues.

#### Scenario: Custom feature ID field
- **WHEN** `jira.feature_id_field` is `customfield_10050` and that field contains `F0007`
- **THEN** the started change's feature IDs include `F0007`

#### Scenario: Custom status map
- **WHEN** `jira.status_map` maps `Dev Ready` to `in_dev`
- **THEN** an issue in status `Dev Ready` is treated as `in_dev`
