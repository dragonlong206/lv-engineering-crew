## Purpose

Defines how LV retrieves Jira issues and synchronizes their data into LV's ticket model, including status and comment write-back, independent of how credentials are configured.

## ADDED Requirements

### Requirement: Fetch a Jira issue as a normalized ticket
The system SHALL fetch a Jira issue by key from a given Jira base URL using supplied credentials and return a ticket containing its key, title (summary), plain-text description, feature IDs, UI design references, attachment metadata, parent key, and the raw fields.

#### Scenario: Issue exists
- **WHEN** an existing issue key is fetched
- **THEN** the returned ticket has `id` equal to the key, `title` equal to the summary, and a plain-text `description`

#### Scenario: Issue with ADF description
- **WHEN** the issue description is an Atlassian Document Format document
- **THEN** the ticket description is the document's text with paragraphs separated by newlines

#### Scenario: Issue not found
- **WHEN** Jira responds 404 for the key
- **THEN** the system throws an error naming the key and the HTTP status

#### Scenario: Empty summary
- **WHEN** the issue has no summary
- **THEN** the ticket title falls back to the issue key

### Requirement: Authentication modes
The system SHALL support HTTP Basic authentication (email plus API token) and Bearer authentication (personal access token), selected by the credentials supplied, and SHALL NOT include credentials in error messages.

#### Scenario: Basic credentials
- **WHEN** credentials contain an email and API token
- **THEN** requests carry an `Authorization: Basic` header of `email:token`

#### Scenario: Bearer credentials
- **WHEN** credentials contain only a token
- **THEN** requests carry an `Authorization: Bearer` header

### Requirement: Map optional fields to ticket data
The system SHALL read feature IDs, UI design references and parent from caller-specified field identifiers, and SHALL treat the issue's parent link as the ticket's parent when no parent field is specified.

#### Scenario: Feature ID field configured
- **WHEN** a feature-ID field id is given and the field holds a string, option, or array of those
- **THEN** the ticket's feature IDs are the trimmed, comma-split, non-empty values

#### Scenario: Native parent
- **WHEN** the issue has a `parent` and no parent field is specified
- **THEN** the ticket's `parentId` is the parent's key

### Requirement: Search issues by JQL
The system SHALL return all issues matching a JQL query, following pagination until exhausted or a caller-supplied limit is reached.

#### Scenario: Multiple pages
- **WHEN** a JQL search spans more than one result page
- **THEN** all pages are fetched and returned as tickets in order

### Requirement: Sync a batch of issues
The system SHALL import or refresh a list of issue keys, returning the successfully fetched tickets and a list of per-key failures without aborting on a single failure.

#### Scenario: One key fails
- **WHEN** one of several keys cannot be fetched
- **THEN** the other tickets are returned and the failure is listed with its key and message

### Requirement: Write status and comments back
The system SHALL transition an issue to a named status using Jira's available transitions and add a comment to an issue.

#### Scenario: Status reachable
- **WHEN** the requested status matches an available transition's name or target status (case-insensitive)
- **THEN** the system performs that transition

#### Scenario: Status not reachable
- **WHEN** no available transition matches the requested status
- **THEN** the system throws an error listing the available transitions

#### Scenario: Add comment
- **WHEN** a comment is added to an issue
- **THEN** the comment is posted as an ADF document and the call resolves without error

### Requirement: Download attachments
The system SHALL download an issue's attachments into a destination directory using sanitized, de-duplicated filenames, collecting individual failures rather than aborting.

#### Scenario: Duplicate names
- **WHEN** two attachments share a filename
- **THEN** the second is saved with a numeric suffix and neither overwrites the other
