import fs from 'fs';
import path from 'path';

/**
 * Jira REST client: issue retrieval, JQL search, batch sync, and status/comment write-back.
 *
 * Mirrors `src/tools/lark.ts` in shape (plain async functions, credentials as parameters) and
 * deliberately depends on nothing else in LV — no config or type imports — so it can be wired
 * to whatever the Jira auth/config layer resolves. `JiraTicket` is structurally compatible with
 * `LarkTicket` (minus the Lark-only fields) to keep that wiring a simple mapping.
 */

export interface JiraCredentials {
  /** Site root, e.g. `https://acme.atlassian.net` (a trailing slash is tolerated). */
  baseUrl: string;
  /** Account email. When present, Basic auth (`email:token`, Jira Cloud) is used; otherwise Bearer (PAT). */
  email?: string;
  /** API token (Cloud) or personal access token (Data Center). */
  token: string;
  /** REST API version. Defaults to `'3'` (Cloud); use `'2'` for Data Center / Server. */
  apiVersion?: '2' | '3';
}

export interface JiraFieldMapping {
  /** Extra field ids to request (e.g. an Epic Link custom field), readable from `rawFields`. */
  extraFields?: string[];
  /** Field id (e.g. `customfield_10050`) holding feature ID(s). */
  featureIdField?: string;
  /** Field id holding UI design reference(s) (URL text, or an array of strings/`{url|text}`). */
  uiDesignField?: string;
  /** Field id holding a parent issue key; defaults to Jira's native `parent`. */
  parentField?: string;
}

export interface JiraTicket {
  /** The issue key, e.g. `PROJ-123`. */
  id: string;
  title: string;
  /** Plain-text description (ADF flattened). */
  description: string;
  featureIds: string[];
  uiDesignRefs: string[];
  attachments: JiraAttachment[];
  parentId?: string;
  /** Current status name, e.g. `In Progress`. */
  status?: string;
  rawFields: Record<string, unknown>;
}

export interface JiraAttachment {
  id: string;
  name: string;
  /** Authenticated content URL. */
  contentUrl: string;
}

export interface JiraSyncResult {
  tickets: JiraTicket[];
  failures: { id: string; error: string }[];
}

type JiraRecord = Record<string, unknown>;

function buildAuthHeader(creds: JiraCredentials): string {
  if (creds.email) {
    return `Basic ${Buffer.from(`${creds.email}:${creds.token}`).toString('base64')}`;
  }
  return `Bearer ${creds.token}`;
}

function apiRoot(creds: JiraCredentials): string {
  return `${creds.baseUrl.replace(/\/+$/, '')}/rest/api/${creds.apiVersion ?? '3'}`;
}

/** Performs one authenticated request. Error messages never include credentials. */
/** Prefers Jira's own `errorMessages` / `errors` over the raw JSON body. */
function jiraErrorText(raw: string): string {
  try {
    const body = JSON.parse(raw) as { errorMessages?: unknown; errors?: unknown; message?: unknown };
    const msgs = [
      ...(Array.isArray(body.errorMessages) ? body.errorMessages : []),
      ...Object.values((body.errors && typeof body.errors === 'object' ? body.errors : {}) as Record<string, unknown>),
      ...(typeof body.message === 'string' ? [body.message] : []),
    ].filter((m): m is string => typeof m === 'string' && m.length > 0);
    if (msgs.length) return msgs.join('; ');
  } catch {
    // not JSON — fall through to the raw text
  }
  return raw;
}

async function jiraRequest(
  creds: JiraCredentials,
  what: string,
  urlPath: string,
  init: { method?: string; body?: unknown } = {},
): Promise<Response> {
  const response = await fetch(`${apiRoot(creds)}${urlPath}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: buildAuthHeader(creds),
      Accept: 'application/json',
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (!response.ok) {
    const raw = (await response.text().catch(() => '')).slice(0, 300);
    const text = jiraErrorText(raw);
    const hint = response.status === 401 || response.status === 403 ? ' — run `lv jira check` to verify jira_email / jira_api_token and permissions' : '';
    throw new Error(`Jira API error ${response.status} for ${what}: ${text}${hint}`);
  }
  return response;
}

// ---------------------------------------------------------------------------------------------
// Atlassian Document Format
// ---------------------------------------------------------------------------------------------

const ADF_BLOCK_TYPES = new Set([
  'paragraph', 'heading', 'blockquote', 'codeBlock', 'listItem', 'rule', 'tableRow', 'panel',
]);

function adfNodeText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as { type?: string; text?: string; content?: unknown[]; attrs?: Record<string, unknown> };

  if (n.type === 'text') return n.text ?? '';
  if (n.type === 'hardBreak') return '\n';
  if (n.type === 'mention') return String(n.attrs?.text ?? '');
  if (n.type === 'inlineCard') return String(n.attrs?.url ?? '');
  if (n.type === 'emoji') return String(n.attrs?.text ?? n.attrs?.shortName ?? '');

  const children = Array.isArray(n.content) ? n.content : [];
  const inner = children.map(adfNodeText);

  if (n.type === 'bulletList' || n.type === 'orderedList') {
    return inner.map((line, i) => `${n.type === 'orderedList' ? `${i + 1}.` : '-'} ${line.trim()}`).join('\n') + '\n';
  }
  if (n.type === 'tableCell' || n.type === 'tableHeader') return inner.join(' ').trim() + '\t';

  const joined = inner.join('');
  return ADF_BLOCK_TYPES.has(n.type ?? '') ? joined.trimEnd() + '\n' : joined;
}

/**
 * Converts a Jira description — a v3 ADF document or a v2 plain string — to plain text.
 * Blocks become newline-separated lines; returns `''` for null/unrecognized input.
 */
export function adfToText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object') return '';
  return adfNodeText(value).replace(/\n{3,}/g, '\n\n').trim();
}

/** Builds a minimal ADF document from plain text (one paragraph per line). */
function textToAdf(text: string): JiraRecord {
  return {
    type: 'doc',
    version: 1,
    content: text.split('\n').map((line) => ({
      type: 'paragraph',
      content: line ? [{ type: 'text', text: line }] : [],
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------------------------

function toStringList(value: unknown): string[] {
  if (typeof value === 'string') return value.split(',').map((s) => s.trim()).filter(Boolean);
  if (Array.isArray(value)) return value.flatMap(toStringList);
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    // Option / user-style objects: prefer a display value, fall back to url.
    for (const key of ['value', 'name', 'url', 'text']) {
      if (typeof o[key] === 'string') return toStringList(o[key]);
    }
  }
  return [];
}

function extractAttachments(value: unknown): JiraAttachment[] {
  if (!Array.isArray(value)) return [];
  const out: JiraAttachment[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const a = entry as { id?: unknown; filename?: unknown; content?: unknown };
    if (typeof a.content === 'string' && typeof a.filename === 'string') {
      out.push({ id: String(a.id ?? a.filename), name: a.filename, contentUrl: a.content });
    }
  }
  return out;
}

/** Normalizes a raw `GET /issue/{key}` (or search hit) body into a `JiraTicket`. Exported for reuse/verification. */
export function normalizeJiraIssue(issue: JiraRecord, mapping: JiraFieldMapping = {}): JiraTicket {
  const key = String(issue.key ?? '');
  const fields = (issue.fields ?? {}) as Record<string, unknown>;

  const summary = fields.summary;
  const title = typeof summary === 'string' && summary.trim() ? summary : key;

  const parentFromField = mapping.parentField ? toStringList(fields[mapping.parentField])[0] : undefined;
  const nativeParent = (fields.parent as { key?: unknown } | undefined)?.key;
  const parentId = parentFromField ?? (typeof nativeParent === 'string' ? nativeParent : undefined);

  const status = (fields.status as { name?: unknown } | undefined)?.name;

  return {
    id: key,
    title,
    description: adfToText(fields.description),
    featureIds: mapping.featureIdField ? toStringList(fields[mapping.featureIdField]) : [],
    uiDesignRefs: mapping.uiDesignField ? toStringList(fields[mapping.uiDesignField]) : [],
    attachments: extractAttachments(fields.attachment),
    parentId: parentId && parentId !== key ? parentId : undefined,
    status: typeof status === 'string' ? status : undefined,
    rawFields: fields,
  };
}

function requestedFields(mapping: JiraFieldMapping): string[] {
  const base = ['summary', 'description', 'status', 'parent', 'attachment', 'labels', 'project', 'issuetype'];
  for (const f of [mapping.featureIdField, mapping.uiDesignField, mapping.parentField, ...(mapping.extraFields ?? [])]) {
    if (f) base.push(f);
  }
  return base;
}

// ---------------------------------------------------------------------------------------------
// Retrieval
// ---------------------------------------------------------------------------------------------

/** Fetches one issue by key and returns it as a normalized `JiraTicket`. Throws on any non-2xx response. */
export async function fetchJiraTicket(
  issueKey: string,
  creds: JiraCredentials,
  mapping: JiraFieldMapping = {},
): Promise<JiraTicket> {
  const fieldsParam = encodeURIComponent(requestedFields(mapping).join(','));
  const response = await jiraRequest(
    creds,
    `issue ${issueKey}`,
    `/issue/${encodeURIComponent(issueKey)}?fields=${fieldsParam}`,
  );
  return normalizeJiraIssue((await response.json()) as JiraRecord, mapping);
}

/**
 * Returns every issue matching a JQL query, following pagination until exhausted or `limit`
 * tickets are collected. Uses `POST /search/jql` with `nextPageToken` on API v3 (Cloud) and
 * `POST /search` with `startAt` on v2.
 */
export async function searchJiraTickets(
  jql: string,
  creds: JiraCredentials,
  mapping: JiraFieldMapping = {},
  options: { limit?: number; pageSize?: number } = {},
): Promise<JiraTicket[]> {
  const pageSize = options.pageSize ?? 50;
  const fields = requestedFields(mapping);
  const tickets: JiraTicket[] = [];
  const v2 = creds.apiVersion === '2';

  let nextPageToken: string | undefined;
  let startAt = 0;

  for (;;) {
    const body: JiraRecord = v2
      ? { jql, fields, startAt, maxResults: pageSize }
      : { jql, fields, maxResults: pageSize, ...(nextPageToken ? { nextPageToken } : {}) };

    const response = await jiraRequest(creds, 'search', v2 ? '/search' : '/search/jql', {
      method: 'POST',
      body,
    });
    const data = (await response.json()) as {
      issues?: JiraRecord[];
      nextPageToken?: string;
      isLast?: boolean;
      total?: number;
    };

    const issues = data.issues ?? [];
    for (const issue of issues) {
      tickets.push(normalizeJiraIssue(issue, mapping));
      if (options.limit !== undefined && tickets.length >= options.limit) return tickets;
    }

    if (v2) {
      startAt += issues.length;
      if (issues.length === 0 || (data.total !== undefined && startAt >= data.total)) break;
    } else {
      if (!data.nextPageToken || data.isLast || issues.length === 0) break;
      nextPageToken = data.nextPageToken;
    }
  }

  return tickets;
}

/**
 * Imports or refreshes a list of issues. A failure on one key is collected into `failures`
 * rather than thrown, so one bad key doesn't cost the rest of the batch.
 */
export async function syncJiraTickets(
  issueKeys: string[],
  creds: JiraCredentials,
  mapping: JiraFieldMapping = {},
): Promise<JiraSyncResult> {
  const tickets: JiraTicket[] = [];
  const failures: { id: string; error: string }[] = [];
  for (const key of [...new Set(issueKeys)]) {
    try {
      tickets.push(await fetchJiraTicket(key, creds, mapping));
    } catch (err) {
      failures.push({ id: key, error: (err as Error).message });
    }
  }
  return { tickets, failures };
}

// ---------------------------------------------------------------------------------------------
// Write-back
// ---------------------------------------------------------------------------------------------

/** Thrown by `transitionJiraIssue` when the issue has no transition to the requested status (as opposed to an API/auth/network failure). */
export class JiraTransitionNotFoundError extends Error {}

/**
 * Moves an issue to the named status by performing the available transition whose name or
 * target status matches (case-insensitive). Throws, listing what is available, if none match.
 */
export async function transitionJiraIssue(
  issueKey: string,
  statusName: string,
  creds: JiraCredentials,
): Promise<void> {
  const enc = encodeURIComponent(issueKey);
  const response = await jiraRequest(creds, `transitions of ${issueKey}`, `/issue/${enc}/transitions`);
  const data = (await response.json()) as {
    transitions?: { id: string; name: string; to?: { name?: string } }[];
  };
  const transitions = data.transitions ?? [];
  const wanted = statusName.trim().toLowerCase();
  const match = transitions.find(
    (t) => t.name.toLowerCase() === wanted || t.to?.name?.toLowerCase() === wanted,
  );
  if (!match) {
    const available = transitions.map((t) => (t.to?.name ? `${t.name} -> ${t.to.name}` : t.name)).join(', ');
    throw new JiraTransitionNotFoundError(
      `No Jira transition to "${statusName}" available for ${issueKey}. Available: ${available || '(none)'}`,
    );
  }
  await jiraRequest(creds, `transition of ${issueKey}`, `/issue/${enc}/transitions`, {
    method: 'POST',
    body: { transition: { id: match.id } },
  });
}

// Per-process cache so splitting into N sub-tasks looks up the project's issue types once.
const subtaskTypeCache = new Map<string, Promise<{ id: string; name: string } | undefined>>();

function findSubtaskType(projectKey: string, creds: JiraCredentials) {
  const cacheKey = `${creds.baseUrl}|${projectKey}`;
  let hit = subtaskTypeCache.get(cacheKey);
  if (!hit) {
    hit = jiraRequest(creds, `project ${projectKey}`, `/project/${encodeURIComponent(projectKey)}`)
      .then((r) => r.json() as Promise<{ issueTypes?: { id: string; name: string; subtask?: boolean }[] }>)
      .then((project) => project.issueTypes?.find((t) => t.subtask));
    subtaskTypeCache.set(cacheKey, hit);
    // Never cache a failure or a project with no sub-task type (it may be enabled mid-session).
    hit.then((t) => { if (!t) subtaskTypeCache.delete(cacheKey); }, () => subtaskTypeCache.delete(cacheKey));
  }
  return hit;
}

/**
 * Creates a sub-task under `parentKey` in the parent's project and returns its key. The sub-task
 * issue type is looked up from the project's issue types (the one flagged `subtask`), since its
 * name varies ("Sub-task", "Subtask", localized). `labels` are copied onto the new issue.
 */
export async function createJiraSubtask(
  parentKey: string,
  input: { title: string; description?: string; labels?: string[] },
  creds: JiraCredentials,
): Promise<{ key: string }> {
  const projectKey = parentKey.replace(/-\d+$/, '');
  const subtaskType = await findSubtaskType(projectKey, creds);
  if (!subtaskType) {
    throw new Error(`Project ${projectKey} has no sub-task issue type; enable sub-tasks in its issue type settings`);
  }
  const description = input.description?.trim() ? input.description : undefined;
  const fields: Record<string, unknown> = {
    project: { key: projectKey },
    parent: { key: parentKey },
    issuetype: { id: subtaskType.id },
    summary: input.title,
  };
  if (description) fields.description = creds.apiVersion === '2' ? description : textToAdf(description);
  if (input.labels?.length) fields.labels = input.labels;
  const response = await jiraRequest(creds, `sub-task of ${parentKey}`, '/issue', { method: 'POST', body: { fields } });
  const created = (await response.json()) as { key?: string };
  if (!created.key) throw new Error(`Jira did not return a key for the new sub-task of ${parentKey}`);
  return { key: created.key };
}

/** Adds a comment (plain text; sent as ADF on v3, as a string on v2). */
export async function addJiraComment(
  issueKey: string,
  text: string,
  creds: JiraCredentials,
): Promise<void> {
  await jiraRequest(creds, `comment on ${issueKey}`, `/issue/${encodeURIComponent(issueKey)}/comment`, {
    method: 'POST',
    body: { body: creds.apiVersion === '2' ? text : textToAdf(text) },
  });
}

// ---------------------------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------------------------

/** Strips path separators and other filesystem-unsafe characters from an attachment's name. */
export function sanitizeFilename(name: string): string {
  const base = name.replace(/[/\\]/g, '_').replace(/[<>:"|?*\x00-\x1f]/g, '_').trim();
  return base || 'attachment';
}

/** Appends a numeric suffix before the extension on collision with an already-used filename. */
export function dedupeFilename(filename: string, used: Set<string>): string {
  if (!used.has(filename)) return filename;
  const ext = path.extname(filename);
  const stem = filename.slice(0, filename.length - ext.length);
  let n = 2;
  let candidate = `${stem}-${n}${ext}`;
  while (used.has(candidate)) {
    n += 1;
    candidate = `${stem}-${n}${ext}`;
  }
  return candidate;
}

/**
 * Downloads a ticket's attachments into `destDir`. Filenames are sanitized and de-duplicated;
 * one attachment's failure is collected into `failed` rather than thrown.
 */
export async function downloadJiraAttachments(
  attachments: JiraAttachment[],
  destDir: string,
  creds: JiraCredentials,
): Promise<{ downloaded: string[]; failed: { name: string; error: string }[] }> {
  const downloaded: string[] = [];
  const failed: { name: string; error: string }[] = [];
  if (attachments.length === 0) return { downloaded, failed };

  fs.mkdirSync(destDir, { recursive: true });
  const used = new Set<string>();

  for (const attachment of attachments) {
    try {
      const filename = dedupeFilename(sanitizeFilename(attachment.name), used);
      used.add(filename);
      const response = await fetch(attachment.contentUrl, {
        headers: { Authorization: buildAuthHeader(creds) },
      });
      if (!response.ok) {
        throw new Error(`Jira download error ${response.status} for ${attachment.name}`);
      }
      fs.writeFileSync(path.join(destDir, filename), Buffer.from(await response.arrayBuffer()));
      downloaded.push(filename);
    } catch (err) {
      failed.push({ name: attachment.name, error: (err as Error).message });
    }
  }

  return { downloaded, failed };
}
