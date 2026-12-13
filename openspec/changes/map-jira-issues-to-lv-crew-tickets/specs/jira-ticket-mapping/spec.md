## Purpose

Define how a Jira issue and its status translate into LV Crew's source-agnostic `Ticket` model and workflow states, so any Jira-backed ticket source applies one consistent, configurable mapping.

## ADDED Requirements

### Requirement: Issue to ticket field mapping
The system SHALL map a Jira issue to an LV `Ticket` using the issue key as `id`, `fields.summary` as `title`, the plain-text rendering of `fields.description` as `description`, the parent issue key as `parentId`, and the project key as the single `projectRefs` entry.

#### Scenario: Basic issue mapped
- **WHEN** an issue with key `PROJ-12`, summary "Fix login", plain-text description and parent `PROJ-10` is mapped
- **THEN** the ticket has id `PROJ-12`, title "Fix login", that description, `parentId` `PROJ-10` and `projectRefs` `["PROJ"]`

#### Scenario: ADF description rendered as text
- **WHEN** an issue's description is an Atlassian Document Format document with paragraphs, a bullet list and a hard break
- **THEN** the ticket description is plain text with paragraphs separated by blank lines and list items prefixed by `- `

#### Scenario: Missing optional fields
- **WHEN** an issue has no description, parent, attachments or labels
- **THEN** the ticket has an empty description, no `parentId`, and empty `attachments`, `featureIds` and `uiDesignRefs`

### Requirement: Configurable custom field mapping
The system SHALL read feature IDs and UI design references from configurable sources: feature IDs from issue labels matching a configurable prefix pattern or from a configured custom field, and UI design references from a configured custom field (string, URL list, or ADF text).

#### Scenario: Feature IDs from labels
- **WHEN** an issue has labels `["backend", "F0003", "F0007"]` and the feature-ID label pattern is the default `^F\d+$`
- **THEN** `featureIds` is `["F0003", "F0007"]`

#### Scenario: Feature IDs from custom field
- **WHEN** `featureIdField` is `customfield_10050` and the issue holds `"F0001, F0002"` there
- **THEN** `featureIds` is `["F0001", "F0002"]`

#### Scenario: UI design refs from custom field
- **WHEN** `uiDesignField` names a field holding a Figma URL string
- **THEN** `uiDesignRefs` contains that URL

### Requirement: Attachment mapping
The system SHALL map each Jira attachment to a ticket attachment whose `fileToken` is the Jira attachment's content URL (falling back to its id) and whose `name` is its filename.

#### Scenario: Attachments mapped
- **WHEN** an issue has attachments `[{id:"1", filename:"a.png", content:"https://x/a.png"}]`
- **THEN** `attachments` is `[{fileToken:"https://x/a.png", name:"a.png"}]`

### Requirement: Status to workflow state mapping
The system SHALL map a Jira status to an LV workflow state, preferring an explicit per-status-name override (case-insensitive), then Jira's status category (`new`→`todo`, `indeterminate`→`in_dev`, `done`→`done`), and SHALL return `todo` as the fallback for an unknown status. The default status names "In Review"/"Code Review" map to `in_review`, and "Cancelled"/"Won't Do" map to `cancelled`.

#### Scenario: Category-based mapping
- **WHEN** status "In Progress" with category key `indeterminate` is mapped with no overrides
- **THEN** the workflow state is `in_dev`

#### Scenario: Name override wins
- **WHEN** status "QA" with category `indeterminate` is mapped and config maps `QA` to `in_review`
- **THEN** the workflow state is `in_review`

#### Scenario: Default name refinement
- **WHEN** status "In Review" is mapped with no overrides
- **THEN** the workflow state is `in_review`

#### Scenario: Unknown status
- **WHEN** a status has no override, no known category and an unrecognised name
- **THEN** the workflow state is `todo`

### Requirement: Workflow state to Jira status lookup
The system SHALL provide the reverse lookup from an LV workflow state to the candidate Jira status names (config-defined, with defaults), so a sync layer can pick a transition target.

#### Scenario: Reverse lookup
- **WHEN** candidates are requested for `in_dev` with default config
- **THEN** the result includes "In Progress"

#### Scenario: Config-overridden reverse lookup
- **WHEN** config maps `Doing` to `in_dev`
- **THEN** the candidates for `in_dev` include "Doing" before the defaults
