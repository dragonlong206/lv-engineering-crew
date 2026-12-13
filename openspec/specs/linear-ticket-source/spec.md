# linear-ticket-source Specification

## Purpose
Defines how a Linear issue becomes an LV `Ticket` and how `lv start` writes back to Linear (status, sub-issues, attachments, feature IDs, parent), so a Linear-backed repo runs the same flow as a Lark or Jira one.

## Requirements

### Requirement: Issue to ticket mapping
The system SHALL fetch a Linear issue by identifier (for example `ENG-123`) and map it to a `Ticket` using the identifier as `id`, the title as `title`, the markdown description as `description`, the parent issue's identifier as `parentId`, and the team key as the single `projectRefs` entry.

#### Scenario: Basic issue mapped
- **WHEN** issue `ENG-12` titled "Fix login" with a markdown description and parent `ENG-10` is fetched
- **THEN** the ticket has id `ENG-12`, title "Fix login", that description, `parentId` `ENG-10` and `projectRefs` `["ENG"]`

#### Scenario: Issue not found
- **WHEN** Linear has no issue with the identifier
- **THEN** the system throws an error naming the identifier

#### Scenario: Missing optional fields
- **WHEN** an issue has no description, parent, labels or attachments
- **THEN** the ticket has an empty description, no `parentId`, and empty `featureIds`, `uiDesignRefs` and `attachments`

### Requirement: Feature IDs from labels
The system SHALL take the ticket's feature IDs from the issue's labels whose names match `^F\d+$`, or the pattern in `linear.feature_id_label_pattern` when set, de-duplicated.

#### Scenario: Default pattern
- **WHEN** an issue has labels `["backend", "F0003", "F0007"]`
- **THEN** `featureIds` is `["F0003", "F0007"]`

#### Scenario: Custom pattern
- **WHEN** `linear.feature_id_label_pattern` is `^feat-\d+$` and the issue has label `feat-12`
- **THEN** `featureIds` is `["feat-12"]`

### Requirement: Feature ID from a feature-labelled issue
When `linear.feature_parent_label` is set, the system SHALL add the identifier of the nearest issue carrying that label (compared case-insensitively) to the ticket's feature IDs, checking the ticket itself first and then its ancestors. Sub-issues created by `lv start` SHALL NOT copy that label from the parent.

#### Scenario: Ancestor carries the label
- **WHEN** `feature_parent_label` is `Feature`, issue `LV-7` has no such label and its parent `LV-2` does
- **THEN** `featureIds` contains `LV-2`

#### Scenario: Issue itself carries the label
- **WHEN** `feature_parent_label` is `Feature` and issue `LV-2` has label `feature`
- **THEN** `featureIds` contains `LV-2`

#### Scenario: Not configured
- **WHEN** `feature_parent_label` is unset
- **THEN** only labels matching the feature ID pattern contribute feature IDs

#### Scenario: Sub-issue creation
- **WHEN** the parent has labels `Feature` and `backend` and sub-issues are created
- **THEN** the sub-issues get `backend` but not `Feature`

### Requirement: Attachments and UI design references
The system SHALL treat Linear link attachments whose URL host is `figma.com` as UI design references, and files uploaded into the issue description (URLs on `uploads.linear.app`) as downloadable ticket attachments named by their file name, downloaded with the API key and with de-duplicated, sanitized file names. Failures SHALL be collected per file rather than aborting.

#### Scenario: Figma link
- **WHEN** an issue has a link attachment `https://www.figma.com/file/abc`
- **THEN** `uiDesignRefs` contains that URL

#### Scenario: Uploaded file
- **WHEN** the description embeds `[spec.pdf](https://uploads.linear.app/<id>/<id>/<id>)`
- **THEN** the ticket has an attachment named `spec.pdf` (the markdown link text, since upload URLs carry no file name) and `lv start` downloads it into the change's attachments directory

#### Scenario: Uploaded file without link text
- **WHEN** the description embeds a bare `https://uploads.linear.app/...` URL and the served file has a `Content-Disposition` file name
- **THEN** the attachment is saved with that file's extension added to its URL-derived name

#### Scenario: Download failure
- **WHEN** one attachment cannot be downloaded
- **THEN** the others are still downloaded and the failure is reported with its file name

### Requirement: Status write-back
The system SHALL, on `lv start`, move the issue to a started-type workflow state of its team, choosing the first state whose name matches a `linear.status_map` entry mapped to `in_dev`, else the team's first state of type `started`, and SHALL do nothing when the issue is already in a started-type state. Failures SHALL warn without aborting `lv start`.

#### Scenario: Issue not started
- **WHEN** an issue in a `backlog` or `unstarted` state is started
- **THEN** it is moved to the mapped or first started state and a success line is printed

#### Scenario: Already started
- **WHEN** the issue's state type is already `started`
- **THEN** no update request is sent

#### Scenario: Update fails
- **WHEN** Linear rejects the state update
- **THEN** a warning including Linear's message is printed and `lv start` continues

### Requirement: Sub-issue creation
The system SHALL create one Linear sub-issue per suggested sub-task under the parent issue, in the parent's team, with the suggested title and description and the parent's labels (except the `linear.feature_parent_label` label), collecting a per-sub-task failure instead of aborting.

#### Scenario: Sub-issues created
- **WHEN** a confirmed split suggests three sub-tasks
- **THEN** three issues are created with `parent` set to the original issue and their identifiers are returned

#### Scenario: One failure
- **WHEN** creating one sub-issue fails
- **THEN** the others are still created and the failure is listed with its title and message

### Requirement: Feature ID write-back is a no-op
The system SHALL NOT write feature IDs back to Linear.

#### Scenario: New feature allocated
- **WHEN** `lv start` allocates a new feature ID for a Linear ticket
- **THEN** no Linear mutation is sent for it
