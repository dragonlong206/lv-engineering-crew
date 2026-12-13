## Context

`Ticket` and `TicketSource` (`src/integrations/tickets/types.ts`) are source-agnostic. Lark's status is a free string (`lark.status_field`, `in_dev_status_value`); LV has no enumerated workflow-state type yet. Sibling sub-tickets build Jira auth/config and lookup/sync in parallel, so this change must not touch shared files.

## Goals / Non-Goals

**Goals:**
- A pure module (no I/O, no config loading) that is trivially unit-testable and callable by the sync layer.
- Own types for the Jira issue subset and for the mapping config.

**Non-Goals:**
- Fetching issues, auth, `zod` config schema registration, or a `TicketSource` implementation (sibling sub-tickets).
- Writing status back to Jira (only the reverse lookup of candidate names is provided).

## Decisions

- **Own `JiraMappingConfig` interface, not a zod schema in `src/types.ts`.** Avoids merge conflicts; the config sub-ticket can validate and pass a compatible object. All fields optional with defaults.
- **Status mapping precedence: name override > default name table > status category > `todo`.** Names matter for refinement (In Review, Cancelled) that categories can't express; overrides always win.
- **LV workflow states are a string union `todo | in_dev | in_review | done | cancelled`**, exported with `LV_WORKFLOW_STATES`. `in_dev` matches the existing `in_dev_status_value` concept.
- **ADF to plain text via a small recursive walker** (paragraph, heading, lists, code block, hard break, mention, inline text); unknown nodes fall back to their children's text. Avoids a dependency.
- **Attachment `fileToken` = Jira `content` URL** (id fallback), since Jira downloads are URL-addressed.
- **`raw` holds the original issue** for the sync layer's write-backs.

## Risks / Trade-offs

- [Custom fields vary per Jira instance] → field IDs are config-driven; absent fields yield empty values.
- [Default status names are English-only] → overridable via `statusMap`.
