# Configuration

## 1. Repo config (`.lv.yaml` at the root of the target repo)

```yaml
# Which ticket system `lv start` uses: lark (default) | jira. The selected system's block
# (`lark:` or `jira:`) is required; the other one can be omitted.
# ticket_source: lark
lark:
  base_id: "YOUR_BASE_ID"
  table_id: "YOUR_TABLE_ID"
  feature_id_field: "Feature ID" # column name for feature IDs in Lark Base
  title_field: "Title" # column name used as the ticket title (branch {summary}, analysis prompt)
  # ui_design_field: "UI Design" # column holding a ticket's UI design reference — omit to skip capture
  # attachment_field: "Attachment" # Lark attachment column — omit to skip; files are downloaded into docs/changes/<change-id>/attachments/
  # subtask_parent_field: "Parent" # Link field back to the parent ticket — sub-tickets created by a split inherit features/project through it
  # assignee_field: "Assignee" # person or link field — copied onto sub-tickets created by a split; omit to skip
  # order_field: "Order" # column copied onto sub-tickets created by a split; omit to skip

default_branch: main

# Branch naming per type — {ticket_id} and {summary} are the only placeholders
# ({summary} is a slug of the ticket title, filled in by `lv start`). Omit to
# use the built-in default:
#   { feature: "feature/{ticket_id}-{summary}", hotfix: "hotfix/{ticket_id}-{summary}" }
#
# An entry can be a plain pattern string (forks from default_branch above), or
# an object with a base_branch to fork that type from something else instead —
# e.g. a gitflow-style repo where hotfixes branch off master while features
# branch off develop:
branch_types:
  feature:
    pattern: "feature/{ticket_id}-{summary}"
    base_branch: develop
  hotfix:
    pattern: "hotfix/{ticket_id}-{summary}"
    base_branch: master
default_branch_type: feature # used when `lv start` is run without --type

model: openai/gpt-4o # default model

models: # per-step model — omit to use the default
  bootstrap: openai/gpt-4o-mini

feature_id_prefix: "F" # used by `lv start`'s inline feature bootstrap to allocate feature IDs (e.g. F0001)
feature_id_digits: 4

# Which files `lv bootstrap`/`lv init` read from the target repo.
# Omit either to use the built-in default, which already covers a broad set
# of stacks (TS/JS, Python, Go, Java/Kotlin, Ruby, Rust, C#/.NET/ASP.NET,
# PHP, C/C++, Swift). Override for a stack the default doesn't cover.
scan_extensions: [cs, vb, cshtml, razor, csproj, sln, json, xml, config]
scan_skip_dirs: [bin, obj, .vs, packages, node_modules, .git]
```

**UI Design field** (`lark.ui_design_field`): if a ticket carries a UI design reference — a Figma link, an HTML prototype, or an attached image/PDF — point this at that Lark Base column and `lv start` captures it automatically. It works regardless of the column's type (plain text/URL field, a Lark attachment field with one or more files, or a Lark URL-type field) — `lv` normalizes whatever shape it reads into a flat list of references. Captured references land in `docs/changes/<change-id>/state.yaml` (`ui_design`) and, when a referenced feature is bootstrapped inline, in that feature's generated docs too. `lv` only captures the reference — it never fetches or analyzes the design itself. `lv init` also patches your coding agent's `/opsx:propose` workflow so that when it writes the proposal, it attempts to view the referenced design and reflect what it finds — preferring the [Figma Dev Mode MCP Server](https://developers.figma.com/docs/figma-mcp-server/) for a Figma link when you have one configured, otherwise fetching the URL or reading a local file directly, and falling back to just citing the reference if it can't be reached. Omit `ui_design_field` to skip this entirely.

**Attachment field** (`lark.attachment_field`): point this at the Lark Base attachment column holding a ticket's documents, screenshots, or videos. Unlike `ui_design_field` (which only records a reference), `lv start` downloads each file into `docs/changes/<change-id>/attachments/` and records the repo-relative paths in `state.yaml`, so your coding agent can read them. For a sub-ticket created by a split, the parent ticket's attachments are merged in too. Omit it to skip attachment capture.

## 2. Credentials

**Option A — local override file (recommended)**

```bash
# create .lv.local.yaml next to .lv.yaml with the keys below (the repo ships a
# .lv.local.yaml.sample you can copy if you cloned it); the file is gitignored
```

```yaml
lark_app_id: cli_xxx
lark_app_secret: xxx
openai_api_key: sk-xxx
# anthropic_api_key: sk-ant-xxx  # only if using Anthropic models
```

**Option B — env vars**

```bash
export LARK_APP_ID=cli_xxx
export LARK_APP_SECRET=xxx
export OPENAI_API_KEY=sk-xxx
```

Env vars take priority over `.lv.local.yaml`.

`lark_app_id`/`lark_app_secret` come from a custom app on the Lark Open Platform (open.larksuite.com → your app → Credentials & Basic Info), added as a collaborator on the target Base with Bitable read permission. `lv start` exchanges them for a short-lived `tenant_access_token` per request via the [internal tenant access token API](https://open.larksuite.com/document/server-docs/getting-started/api-access-token/auth-v3/tenant_access_token_internal) — no long-lived token to manage or rotate.

## 3. Jira (optional)

Connection settings go in `.lv.yaml`; credentials in `.lv.local.yaml` (or `JIRA_EMAIL` / `JIRA_API_TOKEN` env vars).

```yaml
# .lv.yaml
jira:
  base_url: https://acme.atlassian.net   # required
  deployment: cloud                       # cloud (default) | server (Server/Data Center)
  # project_key: ABC                      # optional; `lv jira check` also verifies access
  # feature_id_field: customfield_10050   # custom field holding feature IDs (default: labels matching F\d+)
  # feature_id_source: epic               # use the ticket's Epic key (e.g. KAN-5) as its feature ID; no Epic -> falls back to the line above
  # epic_link_field: customfield_10014    # classic company-managed projects only ("Epic Link"); team-managed needs nothing
  # ui_design_field: customfield_10051    # custom field holding UI design links (default: not captured)
  # status_map:                           # Jira status name -> LV state (todo|in_dev|in_review|done|cancelled)
  #   Dev Ready: in_dev
```

```yaml
# .lv.local.yaml
jira_email: you@example.com   # Jira Cloud only
jira_api_token: xxx           # Cloud: API token; Server/DC: personal access token
```

Keep `.lv.local.yaml` out of git (add it to `.gitignore`): `lv start` commits everything with `git add -A`, so an un-ignored credentials file would be committed along with the change.

`cloud` uses HTTP Basic (email + API token) against REST API v3; `server` uses a Bearer personal access token against API v2. Run `lv jira check` to validate the setup — it reports configuration, credentials (authenticated user) and, if `project_key` is set, project access, and exits non-zero on any failure.

To use Jira with `lv start`, set `ticket_source: jira` in `.lv.yaml` and add the `jira:` block above; the `lark:` block is then not needed. With Jira, `lv start` skips the Lark-only steps (Features-table sync and feature-ID write-back — feature IDs are read from labels or `feature_id_field`), and splitting a ticket creates Jira sub-tasks under it (the project must have a sub-task issue type; they inherit the parent's feature labels). `status_map` is also used when moving the issue to an in-development status.

## 4. Linear (optional)

Connection settings go in `.lv.yaml`; the API key in `.lv.local.yaml` (or the `LINEAR_API_KEY` env var). Create a personal API key in Linear under Settings, Account, Security & access.

```yaml
# .lv.yaml
ticket_source: linear
linear:
  team_key: ENG                         # optional; `lv linear check` also verifies access to the team
  # status_map:                           # Linear workflow state name -> LV state (todo|in_dev|in_review|done|cancelled)
  #   Doing: in_dev
  # feature_id_label_pattern: "^F\\d+$"   # labels that are feature IDs (default: F followed by digits)
  # feature_parent_label: "Feature"   # issues (or their ancestors) with this label supply the feature ID, e.g. LV-2 (looks up at most 5 ancestor levels)
  # api_url: https://api.linear.app/graphql
```

```yaml
# .lv.local.yaml
linear_api_key: lin_api_xxx
```

Run `lv linear check` to validate the setup (configuration, API key, and team access when `team_key` is set). With `ticket_source: linear`, `lv start ENG-123` fetches the issue by identifier, takes feature IDs from labels (and from the nearest issue carrying `feature_parent_label`, if set, checking the issue itself first and then its ancestors), treats Figma links as UI design references, downloads files uploaded into the description, moves the issue to a started workflow state (first state in `status_map` mapped to `in_dev`, else the team's first started state), and creates Linear sub-issues when a ticket is split. The `lark:` block is not needed, and Lark-only steps (Features-table sync, feature-ID write-back) are skipped.
